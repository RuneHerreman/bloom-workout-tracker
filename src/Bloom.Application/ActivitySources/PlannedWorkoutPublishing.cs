using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Makes the calendar of a connected app say what the running program says for the coming two weeks (#354): sends what is new or
/// changed and takes off what was skipped, moved away or deleted. Compares with what was sent before, so nothing changed means no
/// request. Days that have passed are left as they are. A refusal stops it until the person connects again.
/// </summary>
public class PlannedWorkoutPublishing(
    IUnitOfWork uow,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    ILogger<PlannedWorkoutPublishing> logger
)
{
    /// <summary>Today and the days after it that are kept on the calendar.</summary>
    public const int Days = 14;
    /// <summary>A workout that was missed can still move to later in its week; after this what was sent is forgotten.</summary>
    private const int Remembered = 7;

    private sealed record Wanted(DateOnly PlannedOn, PlannedWorkout Workout)
    {
        public string Fingerprint { get; } = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(Workout)));
    }

    /// <param name="asked">The person asked for it: try again right after a failure too.</param>
    public async Task Run(ActivitySourceConnectionId id, IPlannedWorkoutPublisher publisher, DateTime now, bool asked, CancellationToken ct)
    {
        var connections = uow.Repo<IActivitySourceConnectionRepository>();
        if (await connections.ById(id) is not { HasValue: true } found) return;
        var conn = found.Value;
        if (!conn.MayPublish(now) && !asked) return;
        if (await uow.Repo<IUserRepository>().ById(conn.UserId) is not { HasValue: true } user) return;
        if (user.Value.Preferences is not { CardioModule: true, ProgramsModule: true }) return;

        PublishProblem problem;
        try
        {
            await Publish(conn, user.Value, publisher, now, ct);
            if (conn.PublishProblem is null) return;
            conn.MarkPublished();
            await connections.Save(conn);
            await uow.Do(ct);
            return;
        }
        catch (ActivitySourceAccessRevokedException ex)
        {
            logger.LogWarning(ex, "{Source} refused planned workouts for user {UserId}", conn.Source, conn.UserId);
            problem = PublishProblem.AccessRefused;
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            logger.LogWarning(ex, "Sending planned workouts to {Source} failed for user {UserId}", conn.Source, conn.UserId);
            problem = PublishProblem.Failed;
        }

        // Without what the failed attempt left behind.
        uow.Discard();
        if (await connections.ById(id) is not { HasValue: true } fresh) return;
        fresh.Value.MarkPublishFailed(problem, now);
        await connections.Save(fresh.Value);
        await uow.Do(ct);
    }

    private async Task Publish(ActivitySourceConnection conn, User user, IPlannedWorkoutPublisher publisher, DateTime now, CancellationToken ct)
    {
        var repo = uow.Repo<IPublishedWorkoutRepository>();
        var today = LocalDays.Of(now, LocalDays.ZoneOf(user));
        var wanted = await Planned(user, publisher, today, ct);
        var sent = (await repo.OfUser(user.Id, conn.Source, ct)).ToList();

        // What is on another account's calendar, or long past, is no longer ours to change.
        foreach (var old in sent.Where(s => s.ExternalAccountId != conn.ExternalAccountId || s.Date < today.AddDays(-Remembered)).ToList())
        {
            await repo.Remove(old);
            sent.Remove(old);
        }

        var byDay = sent.ToDictionary(s => s.PlannedOn);
        var changed = wanted.Where(w => byDay.GetValueOrDefault(w.PlannedOn)?.Fingerprint != w.Fingerprint).ToList();
        var gone = sent.Where(s => s.Date >= today && wanted.All(w => w.PlannedOn != s.PlannedOn)).ToList();
        if (changed.Count + gone.Count > 0)
        {
            var token = await importer.EnsureValidToken(sources.Named(conn.Source), conn, uow, ct);
            // Saved one by one: when a later one fails, the ones before it aren't sent twice.
            foreach (var s in gone)
            {
                await publisher.Remove(token, s.ExternalId, ct);
                await repo.Remove(s);
                await uow.Do(ct);
            }
            foreach (var w in changed)
            {
                var before = byDay.GetValueOrDefault(w.PlannedOn);
                var externalId = await publisher.Publish(token, w.Workout, before?.ExternalId, ct);
                if (before is null) before = PublishedWorkout.Create(user.Id, conn.Source, conn.ExternalAccountId, w.PlannedOn, w.Workout.Date, externalId, w.Fingerprint);
                else before.Update(w.Workout.Date, externalId, w.Fingerprint);
                await repo.Save(before);
                await uow.Do(ct);
            }
            logger.LogInformation("{Source} calendar of user {UserId}: {Changed} sent, {Gone} removed", conn.Source, user.Id, changed.Count, gone.Count);
        }
        await uow.Do(ct);
    }

    private async Task<IReadOnlyList<Wanted>> Planned(User user, IPlannedWorkoutPublisher publisher, DateOnly today, CancellationToken ct)
    {
        var running = (await uow.Repo<ITrainingProgramRepository>().ForUser(user.Id, ct)).FirstOrDefault(p => p.StartDate is not null);
        if (running is null) return [];
        var slots = PlannedWorkoutCalendar.Slots(running.ToData(), today, today.AddDays(Days - 1));
        if (slots.Count == 0) return [];

        var templates = (await uow.Repo<IWorkoutTemplateRepository>().ByIds(user.Id, [.. slots.Select(s => new WorkoutTemplateId(s.TemplateId)).Distinct()], ct)).ToDictionary(t => t.Id.Value);
        var disciplines = new Dictionary<ExerciseId, CardioDiscipline?>();
        foreach (var id in templates.Values.SelectMany(t => t.TemplateExercises).Select(e => e.ExerciseId).Distinct())
            disciplines[id] = await uow.Repo<IExerciseRepository>().ById(id) is { HasValue: true } exercise ? exercise.Value.Discipline : null;

        var wanted = new List<Wanted>();
        foreach (var slot in slots)
        {
            // A deleted template leaves its day empty.
            if (!templates.TryGetValue(slot.TemplateId, out var template)) continue;
            foreach (var discipline in publisher.Disciplines)
            {
                var steps = PlannedWorkoutCalendar.Steps(template, slot, disciplines, discipline, user.HeartRateZones);
                if (steps.Count == 0) continue;
                // shortcut: one workout per day per app; a second discipline needs its own PublishedWorkout key.
                wanted.Add(new Wanted(slot.PlannedOn, new PlannedWorkout(
                    string.Create(CultureInfo.InvariantCulture, $"bloom-{running.Id.Value:N}-{slot.PlannedOn:yyyyMMdd}"), slot.Date, template.Name.Value, discipline, steps)));
                break;
            }
        }
        return wanted;
    }
}
