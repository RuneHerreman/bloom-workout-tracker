using Bloom.Application.Programs;
using Bloom.Application.SessionPlans;
using Bloom.Application.SickDays;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.SickDays;

/// <summary>Marking sick days and getting better again (#395).</summary>
public sealed class SickPeriodTests : ApplicationTestBase
{
    /// <summary>A Thursday.</summary>
    private static readonly DateOnly Today = new(2026, 12, 10);

    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);
    }

    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    public SickPeriodTests() => UserRepository.Save(_user);

    private StubCurrentUser Me => StubCurrentUser.With(_user.Id);

    private async Task<SickPeriodData> Save(int start, int? end = null, Guid? id = null) =>
        (await new SaveSickPeriod(UnitOfWork, Me, new Clock()).Execute(
            new SaveSickPeriodInput(id, Today.AddDays(start), end is { } e ? Today.AddDays(e) : null))).Period;

    private async Task<IReadOnlyList<SickPeriodData>> All(UserId? who = null) =>
        (await new GetSickPeriods(UnitOfWork, StubCurrentUser.With(who ?? _user.Id)).Execute(new GetSickPeriodsInput())).Periods;

    private Task<EndSickPeriodOutput> End(Guid id, int lastDay, ProgramReturnChoice? choice = null) =>
        new EndSickPeriod(UnitOfWork, Me, new Clock()).Execute(new EndSickPeriodInput(id, Today.AddDays(lastDay), Today, choice));

    [Fact]
    public async Task A_period_is_added_changed_and_deleted_the_latest_first()
    {
        var old = await Save(-30, -28);
        var now = await Save(0);
        Assert.Equal([now, old], await All());

        await Save(-29, -26, old.Id);
        Assert.Equal((Today.AddDays(-29), Today.AddDays(-26)), (await All())[1] is var p ? (p.Start, p.End!.Value) : default);

        await new DeleteSickPeriod(UnitOfWork, Me).Execute(new DeleteSickPeriodInput(old.Id));
        Assert.Equal([now], await All());
    }

    [Theory]
    [InlineData(-28, -26)] // Shares its first day with the last one of the other.
    [InlineData(-32, null)]
    [InlineData(-29, -29)]
    [InlineData(-10, -11)] // Ends before it starts.
    [InlineData(2, null)]
    [InlineData(-1, 2)]
    public async Task Overlapping_reversed_and_future_days_are_refused(int start, int? end)
    {
        await Save(-30, -28);
        await Assert.ThrowsAsync<InvalidSickPeriodException>(() => Save(start, end));
        Assert.Single(await All());
    }

    [Fact]
    public async Task Someone_elses_period_is_not_there()
    {
        var other = User.Create("other@example.com", "bob", "hash", "Bob", "Jones", 80m, 180, 3, new DateOnly(1990, 1, 1));
        await UserRepository.Save(other);
        var mine = await Save(-3);

        Assert.Empty(await All(other.Id));
        await Assert.ThrowsAsync<SickPeriodNotFoundException>(() =>
            new DeleteSickPeriod(UnitOfWork, StubCurrentUser.With(other.Id)).Execute(new DeleteSickPeriodInput(mine.Id)));
    }

    [Fact]
    public async Task Switched_off_they_are_hidden_and_kept()
    {
        await Save(-3);
        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = false });
        Assert.Empty(await All());
        Assert.False((await SickDaySet.Of(UnitOfWork, _user, default)).Any);
        await Assert.ThrowsAsync<SickDaysOffException>(() => Save(-20, -19));

        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = true });
        Assert.Single(await All());
        Assert.True((await SickDaySet.Of(UnitOfWork, _user, default)).Contains(Today));
    }

    [Fact]
    public async Task Getting_better_ends_it_and_picks_the_program_up_where_asked()
    {
        var program = TrainingProgram.Create(_user.Id, "Mondays", [ProgramDay.Create(DayOfWeek.Monday, Guid.NewGuid())],
            [ProgramWeek.Create(3), ProgramWeek.Create(2), ProgramWeek.Create(1)]);
        var monday = Today.AddDays(-3);
        program.Start(monday.AddDays(-7), repeats: false);
        await ProgramRepository.Save(program);
        var period = await Save(-4);
        await new SkipProgramWorkouts(UnitOfWork, Me).Execute(new SkipProgramWorkoutsInput(program.Id.Value, [monday, monday.AddDays(7)]));

        // Asking changes nothing.
        var asked = (await new GetSickReturn(UnitOfWork, Me).Execute(new GetSickReturnInput(period.Id, Today.AddDays(-1), Today))).Program!;
        Assert.Equal((monday.AddDays(7), 3), (asked.From, asked.Weeks));
        Assert.Equal([2, 1, 3], asked.Options.Select(o => o.Week!.Value));
        Assert.Equal(2, program.Changes.Count);

        await End(period.Id, -1, ProgramReturnChoice.ContinueWhereLeftOff);

        Assert.Equal(Today.AddDays(-1), Assert.Single(await All()).End);
        Assert.Equal(monday, Assert.Single(program.Changes).Date);
        Assert.Equal(2, SessionPlanner.WeekOf(program.ToData(), monday.AddDays(7), out var number)!.Rir);
        Assert.Equal(2, number);
        // Before the shift it stays what it was.
        SessionPlanner.WeekOf(program.ToData(), monday, out number);
        Assert.Equal(2, number);
        // And a week longer.
        Assert.NotNull(SessionPlanner.WeekOf(program.ToData(), monday.AddDays(14), out number));
        Assert.Equal(3, number);
    }

    [Fact]
    public async Task Without_a_program_there_is_nothing_to_choose()
    {
        var period = await Save(-4);
        Assert.Null((await new GetSickReturn(UnitOfWork, Me).Execute(new GetSickReturnInput(period.Id, Today, Today))).Program);
        await End(period.Id, 0);
        await Assert.ThrowsAsync<InvalidSickPeriodException>(() => End(period.Id, -5));
    }
}
