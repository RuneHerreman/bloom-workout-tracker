using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.HealthSources;

/// <param name="Zip">The uploaded file; must be seekable.</param>
/// <param name="TimeZone">The person's IANA time zone, for times the file stores without an offset.</param>
public sealed record ImportHealthArchiveInput(Stream Zip, string? TimeZone);

/// <param name="Source">The key to remove this data again with.</param>
/// <param name="Steps">Days of steps created or updated.</param>
/// <param name="Sleep">Sleeps created or updated.</param>
/// <param name="Heart">Days of heart metrics created or updated.</param>
/// <param name="Body">Days of the body log created or updated.</param>
public sealed record ImportHealthArchiveOutput(string Source, string DisplayName, int Steps, int Sleep, int Heart, int Body);

/// <summary>Reads another app's export file into health records. Uploading the same file again changes nothing.</summary>
public class ImportHealthArchive(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IHealthArchive> archives,
    ILogger<ImportHealthArchive> logger
) : IUseCase<ImportHealthArchiveInput, ImportHealthArchiveOutput>
{
    public async Task<ImportHealthArchiveOutput> Execute(ImportHealthArchiveInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        await HealthIngest.EnsureHealthDataOn(uow, userId);
        var zone = input.TimeZone is { } id && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var found) ? found : TimeZoneInfo.Utc;

        foreach (var reader in archives)
        {
            input.Zip.Position = 0;
            if (await reader.Read(input.Zip, zone, ct) is not { } data) continue;

            bool Possible(DateOnly d) => d >= HealthIngest.EarliestAllowedDate && d <= HealthIngest.LatestAllowedDate();
            var origin = reader.Origin;
            var steps = await HealthRecordStore.DailyActivity(origin, userId, [.. data.Steps.Where(s => Possible(s.Date))], [], uow, ct);
            var sleep = await HealthRecordStore.Sleep(origin, userId,
                [.. data.Sleep.Where(s => Possible(DateOnly.FromDateTime(s.End.DateTime)))], uow, logger, ct);
            var heart = await HealthRecordStore.Heart(origin, userId,
                [.. HealthMapping.HeartDaysFull(data.RestingHeartRate, data.Hrv, [], data.RespiratoryRate, []).Where(h => Possible(h.Date))], uow, ct);
            var weighed = HealthMapping.BodyDays(data.Weights, data.BodyFat).Where(d => Possible(d.Date)).ToList();
            var body = weighed.Count == 0 ? 0 : await HealthRecordStore.Body(origin, userId, weighed, uow, ct);
            await uow.Do(ct);

            logger.LogInformation("{Source} file imported | User: {UserId} - Steps: {Steps} - Sleep: {Sleep} - Heart: {Heart} - Body: {Body}",
                reader.Name, userId, steps, sleep, heart, body);
            return new ImportHealthArchiveOutput(reader.Name, reader.DisplayName, steps, sleep, heart, body);
        }

        throw new InvalidHealthRecordException("Upload the export.zip from the Apple Health app, or a Google Takeout zip with the Fitbit folder.");
    }
}
