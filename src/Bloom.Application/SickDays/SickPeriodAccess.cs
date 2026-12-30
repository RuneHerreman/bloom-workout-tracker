using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Shared;
using Bloom.Domain.SickDays;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.SickDays;

/// <param name="Start">The first sick day.</param>
/// <param name="End">The last sick day; null = still going.</param>
public sealed record SickPeriodData(Guid Id, DateOnly Start, DateOnly? End);

internal static class SickPeriodAccess
{
    public static SickPeriodData ToData(this SickPeriod p) => new(p.Id.Value, p.StartDate, p.EndDate);

    public static async Task<User> UserWithSickDays(this IUnitOfWork uow, ICurrentUser currentUser)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        return user.Value.Preferences.SickDaysModule ? user.Value : throw new SickDaysOffException("Sick days are switched off in your settings.");
    }

    /// <summary>The current user's period; someone else's is as good as missing.</summary>
    public static async Task<SickPeriod> OwnSickPeriod(this IUnitOfWork uow, ICurrentUser currentUser, Guid id)
    {
        await uow.UserWithSickDays(currentUser);
        var period = await uow.Repo<ISickPeriodRepository>().ById(EntityId.New<SickPeriodId>(id));
        return period.HasValue && period.Value.UserId == currentUser.UserId
            ? period.Value
            : throw new SickPeriodNotFoundException($"Sick period not found | Id: {id}");
    }

    /// <summary>Saves the period unless it reaches into the future or over another one. Clients send their local date, up to a day ahead of UTC.</summary>
    public static async Task SaveChecked(this IUnitOfWork uow, SickPeriod period, TimeProvider time, CancellationToken ct)
    {
        var latest = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime).AddDays(1);
        if (period.StartDate > latest || period.EndDate > latest) throw new InvalidSickPeriodException("A sick day can't be in the future.");
        var repo = uow.Repo<ISickPeriodRepository>();
        if ((await repo.ForUser(period.UserId, ct)).Any(p => p.Id != period.Id && p.Overlaps(period)))
            throw new InvalidSickPeriodException("You already marked some of those days as sick.");
        await repo.Save(period);
    }

    /// <summary>What the domain refuses, as a 400 with its reason.</summary>
    public static T Checked<T>(Func<T> change)
    {
        try { return change(); }
        catch (ArgumentException e) { throw new InvalidSickPeriodException(e.Message); }
    }

    /// <summary>The program that's running; null without one or with Programs off.</summary>
    public static async Task<TrainingProgram?> RunningProgram(this IUnitOfWork uow, User user, CancellationToken ct) => user.Preferences.ProgramsModule
        ? (await uow.Repo<ITrainingProgramRepository>().ForUser(user.Id, ct)).FirstOrDefault(p => p.StartDate is not null)
        : null;

    /// <summary>The first day after the sickness that can still be planned: a period ended afterwards doesn't bring back days gone by.</summary>
    public static DateOnly BackOn(DateOnly lastDay, DateOnly today) => lastDay < today ? today : lastDay.AddDays(1);
}
