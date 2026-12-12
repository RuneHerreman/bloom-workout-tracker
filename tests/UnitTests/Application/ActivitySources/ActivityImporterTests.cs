using Bloom.Application.ActivitySources;

namespace UnitTests.Application.ActivitySources;

public sealed class ActivityImporterTests : ActivitySourceTestBase
{
    [Fact]
    public async Task Two_imports_at_once_save_each_activity_once()
    {
        // The on-load sync and "Import history" clicked while it runs: both check what's already there before either saves.
        Source.Has(Activity());
        var gate = new TaskCompletionSource();
        Source.BeforeTrack = () => gate.Task;
        var importer = Importer();

        var first = importer.Import(Source, "token", null, User.Id, UnitOfWork, CancellationToken.None);
        var second = importer.Import(Source, "token", null, User.Id, UnitOfWork, CancellationToken.None);
        await Task.Delay(100);
        gate.SetResult();
        var results = await Task.WhenAll(first, second);

        Assert.Equal(1, results.Sum(r => r.Imported));
    }
}
