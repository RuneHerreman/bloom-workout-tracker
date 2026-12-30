using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="From">First day (inclusive); null = all of your history (the explorer filters in the browser from there).</param>
/// <param name="To">Last day (inclusive).</param>
/// <param name="Sport">Only routes of this exercise (case-insensitive), e.g. "Outdoor Run"; null = every sport.</param>
public sealed record GetRoutePolylinesInput(DateOnly? From, DateOnly To, string? Sport = null);

/// <param name="WorkoutId">Open the workout (and its streams) with this id.</param>
/// <param name="Polyline">Google encoded polyline, precision 5, simplified with Douglas-Peucker (at most 200 points).</param>
/// <param name="ExerciseOrder">Which exercise of the workout the track belongs to (each exercise with a file has its own route).</param>
public sealed record RoutePolylineData(Guid WorkoutId, DateTime StartedAt, string Sport, double DistanceM, string Polyline, int ExerciseOrder);

public sealed record GetRoutePolylinesOutput(IReadOnlyList<RoutePolylineData> Routes);

/// <summary>
/// The user's simplified tracks in a date range, for the heatmap: small by design (a year of ~300 activities is a few
/// hundred KB), with no streams. Only routes that were processed successfully are listed.
/// </summary>
public class GetRoutePolylines(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetRoutePolylinesInput, GetRoutePolylinesOutput>
{
    /// <summary>A bit over five years, like the health view.</summary>
    public const int MaxDays = 2000;

    public async Task<GetRoutePolylinesOutput> Execute(GetRoutePolylinesInput input, CancellationToken ct = default)
    {
        if (input.From is { } start)
        {
            if (input.To < start)
                throw new InvalidRouteQueryException("'to' must be on or after 'from'.");
            if (input.To.DayNumber - start.DayNumber > MaxDays)
                throw new InvalidRouteQueryException($"A range can span at most {MaxDays} days; leave 'from' out for all of it.");
        }

        // No start: everything. The tracks are simplified to a few hundred bytes each, so all of them stays small.
        var from = input.From?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) ?? DateTime.SpecifyKind(DateTime.MinValue, DateTimeKind.Utc);
        var to = input.To.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var sport = string.IsNullOrWhiteSpace(input.Sport) ? null : input.Sport.Trim();

        var routes = await uow.Repo<IActivityRouteRepository>().Polylines(currentUser.UserId, WorkoutKinds.Workout, from, to, sport, ct);
        return new GetRoutePolylinesOutput([.. routes.Select(r => new RoutePolylineData(r.WorkoutId, r.StartedAt, r.Sport, r.DistanceM, r.Polyline, r.ExerciseOrder))]);
    }
}
