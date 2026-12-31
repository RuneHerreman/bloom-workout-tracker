using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace IntegrationTests;

/// <summary>Food that changes while the expenditure job is calculating (#364) is picked up by its next run.</summary>
[Collection(PostgresCollection.Name)]
public class ExpenditureRaceTests(PostgresFixture db)
{
    private sealed class DuringTheRead(IUnitOfWork inner, Func<Task<bool>> happens) : IUnitOfWork
    {
        private bool _happened;

        public Task Do(CancellationToken ct = default) => inner.Do(ct);

        public void Discard() => inner.Discard();

        public Task Save<TRepository>(IAggregateRoot aggregateRoot) where TRepository : IRepository => inner.Save<TRepository>(aggregateRoot);

        public TRepository Repo<TRepository>() where TRepository : IRepository
        {
            if (typeof(TRepository) == typeof(IFoodDayRepository) && !_happened)
            {
                _happened = happens().GetAwaiter().GetResult();
            }
            return inner.Repo<TRepository>();
        }
    }

    [SkippableFact]
    public async Task Food_logged_during_the_calculation_leaves_it_stale()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        async Task<T> InScope<T>(Func<IUnitOfWork, Task<T>> work)
        {
            await using var scope = factory.Services.CreateAsyncScope();
            return await work(scope.ServiceProvider.GetRequiredService<IUnitOfWork>());
        }
        Task<ExpenditureHistory?> History(IUnitOfWork uow, UserId id) => uow.Repo<IExpenditureHistoryRepository>().ForUser(id);

        var user = User.Register($"race-{Guid.NewGuid():N}@example.com", "hash");
        await InScope(async uow =>
        {
            await uow.Repo<IUserRepository>().Save(user);
            var day = FoodDay.Create(user.Id, DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1));
            day.QuickAdd(null, "Food", Nutrients.Create(2_000, 100, 300, 80));
            await uow.Repo<IFoodDayRepository>().Save(day);
            await uow.Do();
            return true;
        });

        async Task Job(Func<Task<bool>> meanwhile)
        {
            await using var scope = factory.Services.CreateAsyncScope();
            var uow = new DuringTheRead(scope.ServiceProvider.GetRequiredService<IUnitOfWork>(), meanwhile);
            await new RecalculateExpenditure(uow, NullLogger<RecalculateExpenditure>.Instance).Process(DateTime.UtcNow, 1_000, default);
        }

        await Job(() => InScope(async uow =>
        {
            // The job does everyone in turn; ours has a history once it is being calculated.
            if (await History(uow, user.Id) is not { } history) return false;
            history.MarkStale();
            await uow.Do();
            return true;
        }));
        Assert.True(await InScope(async uow => (await History(uow, user.Id))!.IsStale));

        await Job(() => Task.FromResult(true));
        Assert.False(await InScope(async uow => (await History(uow, user.Id))!.IsStale));
    }
}
