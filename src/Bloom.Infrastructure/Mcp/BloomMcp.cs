using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Auth;
using Bloom.Shared.Exceptions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol;
using ModelContextProtocol.AspNetCore;
using ModelContextProtocol.Protocol;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The MCP server: a way for someone's own AI assistant to use Bloom, with their access token.</summary>
public static class BloomMcp
{
    private const string NutritionOff = "Nutrition is turned off in Bloom's settings.";

    public static IServiceCollection AddBloomMcp(this IServiceCollection services)
    {
        services.AddMcpServer()
            .WithHttpTransport(o => o.SessionMode = HttpServerSessionMode.Stateless)
            .WithTools<FoodTools>()
            .WithRequestFilters(filters => filters
                // Nutrition off = the tools aren't listed, and calling one anyway says why.
                .AddListToolsFilter(next => async (request, ct) =>
                    await NutritionOn(request.Services!, ct) ? await next(request, ct) : new ListToolsResult { Tools = [] })
                .AddCallToolFilter(next => async (request, ct) =>
                {
                    if (!await NutritionOn(request.Services!, ct)) throw new McpException(NutritionOff);
                    try
                    {
                        return await next(request, ct);
                    }
                    catch (BloomGeneralException ex)
                    {
                        throw new McpException(ex.Message);
                    }
                }));
        return services;
    }

    public static void MapBloomMcp(this IEndpointRouteBuilder api) =>
        api.MapMcp("/mcp")
            // A token only: a browser session cookie must not be usable here from another site.
            .RequireAuthorization(policy => policy
                .AddAuthenticationSchemes(AuthSchemes.PersonalAccessToken)
                .RequireAuthenticatedUser()
                .AddRequirements(new AccessTokenScopeRequirement()))
            // Every MCP call is a POST; reading needs read, log_food checks for write itself.
            .RequireScope(AccessTokenScopeNames.Read)
            .WithMetadata(new ExcludeFromDescriptionAttribute());

    private static async Task<bool> NutritionOn(IServiceProvider services, CancellationToken ct) =>
        (await services.GetRequiredService<IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput>>()
            .Execute(new GetUserPreferencesInput(), ct)).Preferences.NutritionModule;
}
