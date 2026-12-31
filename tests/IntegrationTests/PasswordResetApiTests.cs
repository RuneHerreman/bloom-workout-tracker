using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace IntegrationTests;

/// <summary>Resetting a password and the sign-in limits (#155), through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class PasswordResetApiTests(PostgresFixture db)
{
    private sealed class Mailbox : IEmailSender
    {
        public ConcurrentQueue<EmailMessage> Sent { get; } = new();
        public bool IsConfigured => true;
        public Task<bool> Send(EmailMessage message, CancellationToken ct = default)
        {
            Sent.Enqueue(message);
            return Task.FromResult(true);
        }
    }

    /// <summary>Requests come from the reverse proxy's container, as in a deployment.</summary>
    private sealed class BehindProxy : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, following) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse("172.18.0.3");
                return following();
            });
            next(app);
        };
    }

    private sealed class LogLines : ILoggerProvider, ILogger
    {
        public ConcurrentQueue<string> Lines { get; } = new();
        public ILogger CreateLogger(string categoryName) => this;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Enqueue(formatter(state, exception));
        public void Dispose() { }
    }

    private static object NewUser(string email) => new
    {
        email,
        password = "old-password",
    };

    private static Task<HttpResponseMessage> Login(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/users/login", new { email, password });

    [SkippableFact]
    public async Task Forgotten_to_signed_in_by_email()
    {
        db.SkipIfUnavailable();
        var mailbox = new Mailbox();
        using var log = new LogLines();
        await using var factory = new BloomApiFactory(db, builder =>
        {
            builder.UseSetting("App:BaseUrl", "https://bloom.test");
            builder.ConfigureLogging(l => l.AddProvider(log));
            builder.ConfigureTestServices(s => s.AddSingleton<IEmailSender>(mailbox));
        });
        using var client = factory.NewClient();
        var email = $"reset-{Guid.NewGuid():N}@example.com";
        (await client.PostAsJsonAsync("/api/users/register", NewUser(email))).EnsureSuccessStatusCode();

        Assert.Contains("true", await client.GetStringAsync("/api/users/password-reset"));
        var known = await client.PostAsJsonAsync("/api/users/password-reset", new { email });
        var unknown = await client.PostAsJsonAsync("/api/users/password-reset", new { email = $"x{email}" });
        Assert.Equal(HttpStatusCode.Accepted, known.StatusCode);
        Assert.Equal(known.StatusCode, unknown.StatusCode);
        Assert.Equal(await known.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());

        for (var i = 0; i < 100 && mailbox.Sent.IsEmpty; i++) await Task.Delay(50);
        var message = Assert.Single(mailbox.Sent);
        Assert.Equal(email, message.To);
        var token = Regex.Match(message.TextBody, "https://bloom.test/reset-password#(\\S+)").Groups[1].Value;

        Assert.Contains("true", await (await client.PostAsJsonAsync("/api/users/password-reset/check", new { token })).Content.ReadAsStringAsync());
        var tooShort = await client.PostAsJsonAsync("/api/users/password-reset/complete", new { token, newPassword = "short" });
        Assert.Equal(HttpStatusCode.BadRequest, tooShort.StatusCode);
        var done = await client.PostAsJsonAsync("/api/users/password-reset/complete", new { token, newPassword = "new-password" });
        Assert.Equal(HttpStatusCode.NoContent, done.StatusCode);
        var again = await client.PostAsJsonAsync("/api/users/password-reset/complete", new { token, newPassword = "new-password" });
        Assert.Equal(HttpStatusCode.Gone, again.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await Login(client, email, "old-password")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await Login(client, email, "new-password")).StatusCode);
        Assert.DoesNotContain(log.Lines, line => line.Contains(token));
    }

    [SkippableFact]
    public async Task Without_email_it_says_so_and_the_server_can_make_a_link()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();

        Assert.Contains("false", await client.GetStringAsync("/api/users/password-reset"));
        var asked = await client.PostAsJsonAsync("/api/users/password-reset", new { email = BloomApiFactory.SeedEmail });
        Assert.Equal(HttpStatusCode.Conflict, asked.StatusCode);

        // Twice: the second link takes the place of the first in the database.
        using var scope = factory.Services.CreateScope();
        var create = scope.ServiceProvider.GetRequiredService<IUseCase<CreatePasswordResetInput, CreatePasswordResetOutput>>();
        var first = await create.Execute(new CreatePasswordResetInput(BloomApiFactory.SeedEmail));
        var second = await create.Execute(new CreatePasswordResetInput(BloomApiFactory.SeedEmail));

        async Task<string> Check(string token) =>
            await (await client.PostAsJsonAsync("/api/users/password-reset/check", new { token })).Content.ReadAsStringAsync();
        Assert.Contains("false", await Check(first.Secret));
        Assert.Contains("true", await Check(second.Secret));
    }

    [SkippableFact]
    public async Task A_client_that_makes_up_its_address_is_still_limited_and_others_are_not()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, builder =>
            builder.ConfigureTestServices(s => s.AddTransient<IStartupFilter, BehindProxy>()));
        using var client = factory.NewClient();

        async Task<HttpResponseMessage> Try(string forwardedFor, string email, string password)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/users/login") { Content = JsonContent.Create(new { email, password }) };
            request.Headers.Add("X-Forwarded-For", forwardedFor);
            return await client.SendAsync(request);
        }

        // nginx adds the real address (203.0.113.7) after whatever the client sent. A new account each time, so only the address counts.
        for (var i = 0; i < 10; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await Try($"198.51.100.{i}, 203.0.113.7", $"nobody{i}@example.com", "wrong")).StatusCode);

        var limited = await Try("198.51.100.99, 203.0.113.7", "nobody@example.com", "wrong");
        Assert.Equal(HttpStatusCode.TooManyRequests, limited.StatusCode);
        Assert.NotNull(limited.Headers.RetryAfter);
        Assert.Contains("Try again", await limited.Content.ReadAsStringAsync());

        // Nor does a device on the home network get past it, whose address nginx adds the same way.
        for (var i = 0; i < 10; i++)
            await Try($"198.51.100.{i}, 192.168.1.50", $"someone{i}@example.com", "wrong");
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Try("198.51.100.99, 192.168.1.50", "someone@example.com", "wrong")).StatusCode);

        var other = await Try("203.0.113.8", BloomApiFactory.SeedEmail, BloomApiFactory.SeedPassword);
        Assert.Equal(HttpStatusCode.NoContent, other.StatusCode);
    }

    [SkippableFact]
    public async Task Guessing_one_account_from_many_addresses_is_limited()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, builder =>
            builder.ConfigureTestServices(s => s.AddTransient<IStartupFilter, BehindProxy>()));
        using var client = factory.NewClient();

        HttpResponseMessage last = null!;
        for (var i = 0; i <= LoginUser.MaxFailures; i++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/users/login") { Content = JsonContent.Create(new { email = "victim@example.com", password = "wrong" }) };
            request.Headers.Add("X-Forwarded-For", $"203.0.113.{i}");
            last = await client.SendAsync(request);
        }

        Assert.Equal(HttpStatusCode.TooManyRequests, last.StatusCode);
        Assert.NotNull(last.Headers.RetryAfter);
    }
}
