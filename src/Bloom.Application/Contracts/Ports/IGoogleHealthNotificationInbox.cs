namespace Bloom.Application.Contracts.Ports;

/// <summary>
/// A Google Health webhook notification: this person's data of this type changed between these local dates.
/// Only used to know what to re-fetch; the content always comes from the API.
/// </summary>
/// <param name="Operation">UPSERT or DELETE.</param>
/// <param name="DataType">The API's data type id, e.g. <c>sleep</c>, <c>steps</c>.</param>
/// <param name="RecordId">For a deleted sleep: which one.</param>
public sealed record GoogleHealthNotification(string HealthUserId, string Operation, string DataType, DateOnly From, DateOnly To, string? RecordId);

/// <summary>Hand-off between the webhook endpoint (which answers at once) and the processing that follows.</summary>
public interface IGoogleHealthNotificationInbox
{
    void Enqueue(GoogleHealthNotification notification);
}
