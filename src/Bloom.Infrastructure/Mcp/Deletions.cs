using System.Security.Cryptography;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.DataProtection;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>What a delete tool answers: a preview with a code, or the delete done.</summary>
/// <param name="Deleted">False for a preview: nothing is gone yet.</param>
/// <param name="ConfirmCode">Pass it as <c>confirm</c> to delete exactly this, for the next few minutes.</param>
public sealed record McpDeletion(bool Deleted, string Message, string? WillDelete = null, string? ConfirmCode = null);

/// <summary>
/// The two calls of a delete (#288): the first shows what would go and hands out a code, the second brings the code back.
/// The code is signed for this user and this item and lasts <see cref="Minutes"/> minutes, so there's nothing to store
/// and a code for another item (or another user's) deletes nothing.
/// </summary>
public sealed class Deletions(IDataProtectionProvider provider, ICurrentUser currentUser)
{
    private const int Minutes = 10;

    private readonly ITimeLimitedDataProtector _protector = provider.CreateProtector("Mcp.Deletions").ToTimeLimitedDataProtector();

    public string Issue(string kind, string key) =>
        _protector.Protect($"{currentUser.UserId.Value:N}|{kind}|{key}", TimeSpan.FromMinutes(Minutes));

    /// <summary>Throws unless <paramref name="code"/> was handed out to this user for exactly this item.</summary>
    public void Check(string kind, string key, string code)
    {
        try
        {
            if (_protector.Unprotect(code) == $"{currentUser.UserId.Value:N}|{kind}|{key}") return;
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException)
        {
            // The same answer as a code for something else.
        }
        throw new McpException("That confirm code is not for this item or has expired. Call again without confirm to get a new one; nothing was deleted.");
    }

    /// <summary>
    /// The first call shows <paramref name="willDelete"/> and a code; the second, with the code, runs <paramref name="delete"/>.
    /// A client that can ask the user (elicitation) gets a yes/no dialog instead and deletes in one call on yes; one that can't,
    /// or that fails to answer, gets the two calls.
    /// </summary>
    public async Task<McpDeletion> Run(McpServer server, string kind, string key, string? confirm, Func<Task<string>> willDelete, Func<Task> delete, CancellationToken ct)
    {
        if (confirm is not null)
        {
            Check(kind, key, confirm);
            await delete();
            return new McpDeletion(true, "Deleted.");
        }

        var what = await willDelete();
        if (server.ClientCapabilities?.Elicitation is not null)
        {
            ElicitResult? answer = null;
            try
            {
                answer = await server.ElicitAsync(new ElicitRequestParams
                {
                    Message = $"Delete {what}? This cannot be undone.",
                    RequestedSchema = new ElicitRequestParams.RequestSchema
                    {
                        Properties = { ["confirm"] = new ElicitRequestParams.BooleanSchema { Title = "Delete it", Default = false } },
                    },
                }, ct);
            }
            catch (Exception ex) when (ex is InvalidOperationException or NotSupportedException or McpException)
            {
                // The client said it could and could not: fall back to the two calls.
            }

            if (answer is not null)
            {
                if (answer.IsAccepted && answer.Content?.TryGetValue("confirm", out var yes) == true && yes.ValueKind == System.Text.Json.JsonValueKind.True)
                {
                    await delete();
                    return new McpDeletion(true, "Deleted.", what);
                }
                return new McpDeletion(false, "The user said no. Nothing was deleted.", what);
            }
        }

        return new McpDeletion(false, "Nothing is deleted yet. Show the user what goes and, once they say yes, call again with confirm.", what, Issue(kind, key));
    }
}
