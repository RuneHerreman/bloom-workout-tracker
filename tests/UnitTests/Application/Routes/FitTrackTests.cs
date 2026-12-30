using System.IO.Compression;
using Bloom.Application.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Users.ValueObjects;
using TestFixtures;

namespace UnitTests.Application.Routes;

/// <summary>Reading FIT files (#398): what comes out of them, and what is refused.</summary>
public sealed class FitTrackTests
{
    private static RouteAnalysis Analyze(byte[] fit) => RouteAnalyzer.Analyze(FitTrack.Parse(fit));
    private static string Refusal(Func<object> read) => Assert.Throws<InvalidTrackException>(read).Message;

    private static byte[] Gzip(byte[] file)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true)) gz.Write(file);
        return ms.ToArray();
    }

    private static byte[] Zip(params (string Name, byte[] File)[] files)
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
            foreach (var (name, file) in files)
            {
                using var entry = zip.CreateEntry(name).Open();
                entry.Write(file);
            }
        return ms.ToArray();
    }

    [Fact]
    public void A_ride_gives_its_time_distance_sensors_and_line()
    {
        var (stats, polyline, streams) = Analyze(FitFile.Ride());

        Assert.Equal(FitFile.Start, stats.StartedAtUtc);
        Assert.Equal(1200, stats.ElapsedSeconds);
        Assert.Equal(1200, stats.MovingSeconds);
        Assert.Equal(6000, stats.DistanceM);
        Assert.InRange(stats.AvgHr!.Value, 128, 132);
        Assert.Equal(140, stats.MaxHr);
        Assert.Equal(85, stats.AvgCadence);
        Assert.Equal(200, stats.AvgPowerW);
        Assert.NotNull(polyline);
        Assert.Equal(streams.Count, streams.Lat.Length);
        Assert.Equal(50, streams.Lat[0], 4);
        Assert.Equal(4, streams.Lon[^1], 4);
        Assert.Equal(20, streams.EleM![0]);
        Assert.All([streams.Hr, streams.Cadence, streams.PowerW], c => Assert.Equal(streams.Count, c!.Length));
    }

    [Fact]
    public void The_old_short_header_and_the_other_byte_order_read_the_same()
    {
        var fit = new FitFile().FileId().Session(2);
        for (var i = 0; i < 3; i++)
            fit.Message(20, bigEndian: true, (253, FitFile.U32, FitFile.Seconds(FitFile.Start) + i * 10), (5, FitFile.U32, i * 5000), (7, FitFile.U16, 210));
        var stats = Analyze(fit.Build(shortHeader: true)).Stats;

        Assert.Equal((100d, 20d, 210d), (stats.DistanceM, stats.ElapsedSeconds!.Value, stats.AvgPowerW!.Value));
    }

    [Fact]
    public void A_time_in_the_message_head_counts_on_from_the_last_full_one_and_past_its_own_end()
    {
        var full = FitFile.Seconds(FitFile.Start);
        var fit = new FitFile().FileId().Session(2)
            .Define(0, 20, false, (253, FitFile.U32), (3, FitFile.U8)).Data(0, false, (FitFile.U32, full), (FitFile.U8, 100))
            .Define(1, 20, false, (3, FitFile.U8));
        // Every 20 s: five bits hold 32, so the second one is already round.
        for (uint i = 1; i <= 3; i++) fit.Data((byte)(0x80 | 1 << 5 | ((full + i * 20) & 0x1F)), false, (FitFile.U8, 100 + i));

        Assert.Equal([0d, 20, 40, 60], FitTrack.Parse(fit.Build()).Select(p => (p.Time!.Value - FitFile.Start).TotalSeconds));
    }

    [Fact]
    public void Fields_that_apps_add_are_skipped()
    {
        var fit = new FitFile().FileId().Session(2);
        // Definition with one field of our own (3 bytes) behind the heart rate.
        fit.Raw(0x40 | 0x20, 0, 0, 20, 0, 2, 253, 4, FitFile.U32, 3, 1, FitFile.U8, 1, 0, 3, 0);
        for (var i = 0; i < 2; i++) fit.Data(0, false, (FitFile.U32, FitFile.Seconds(FitFile.Start) + i), (FitFile.U8, 130), (FitFile.U8, 1), (FitFile.U8, 2), (FitFile.U8, 3));

        Assert.All(FitTrack.Parse(fit.Build()), p => Assert.Equal(130, p.Hr));
    }

    [Fact]
    public void Impossible_values_are_dropped_and_the_rest_of_the_point_stays()
    {
        var fit = new FitFile().FileId().Session(2)
            .Record(0, distanceM: 0, hr: 255, watts: 200)
            .Record(10, distanceM: 50, hr: 250, watts: 60_000)
            .Record(20, distanceM: 100, hr: 140, watts: 220);

        var points = FitTrack.Parse(fit.Build());

        Assert.Equal([null, null, 140], points.Select(p => p.Hr));
        Assert.Equal([200d, null, 220], points.Select(p => p.PowerW));
        Assert.Equal(140, RouteAnalyzer.Analyze(points).Stats.MaxHr);
    }

    [Fact]
    public void An_indoor_ride_has_its_graphs_but_no_line_and_no_climb()
    {
        var fit = new FitFile().FileId().Session(2);
        for (var i = 0; i <= 600; i++) fit.Record(i, distanceM: i * 8, hr: 140, watts: 180, eleM: 20 + i / 50.0);
        var (stats, polyline, streams) = Analyze(fit.Build());

        Assert.Equal((4800d, 600d), (stats.DistanceM, stats.MovingSeconds!.Value));
        Assert.Null(polyline);
        Assert.Null(stats.ElevationGainM);
        Assert.Empty(streams.Lat);
        Assert.Empty(streams.Lon);
        Assert.Equal(streams.Count, streams.PowerW!.Length);
    }

    [Fact]
    public void Without_a_distance_either_the_samples_follow_the_clock_and_all_but_the_pause_is_in_a_zone()
    {
        var fit = new FitFile().FileId().Session(2);
        for (var i = 0; i <= 600; i++) fit.Record(i, hr: i < 300 ? 110 : 170);
        for (var i = 0; i <= 60; i++) fit.Record(1200 + i, hr: 170);
        var (stats, _, streams) = Analyze(fit.Build());

        Assert.Equal(0, stats.DistanceM);
        Assert.Equal(1260, stats.ElapsedSeconds);
        Assert.Equal(660, stats.MovingSeconds);
        Assert.Null(streams.SpeedMps);
        Assert.InRange(streams.Count, 600, RouteAnalyzer.MaxSamples);
        Assert.Equal(1260, streams.TimeS![^1]);
        var zones = ZoneTimeCalculator.Calculate(streams, stats, HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null));
        Assert.Equal(660, zones.Seconds.Sum(), 1);
        Assert.True(zones.Seconds[0] > 100 && zones.Seconds[3] > 300);
        Assert.Empty(BestEffortCalculator.Calculate(EffortSport.Cycling, streams).Efforts);
    }

    [Fact]
    public void A_pool_swim_is_measured_by_its_lengths_and_the_rests_between_them_stand_still()
    {
        var fit = new FitFile().FileId().Session(5, poolM: 25);
        void Length(int from, int seconds, byte kind) => fit.Message(101, (2, FitFile.U32, FitFile.Seconds(FitFile.Start) + from), (3, FitFile.U32, seconds * 1000), (12, FitFile.Enum, kind));
        for (var i = 0; i < 4; i++) Length(i * 25, 25, 1);
        Length(100, 40, 0);
        for (var i = 0; i < 4; i++) Length(140 + i * 25, 25, 1);
        for (var i = 0; i <= 240; i++) fit.Record(i, hr: 135);
        var stats = Analyze(fit.Build()).Stats;

        Assert.Equal(200, stats.DistanceM);
        Assert.Equal(240, stats.ElapsedSeconds);
        Assert.Equal(200, stats.MovingSeconds);
    }

    [Fact]
    public void A_swim_without_points_has_one_at_every_wall()
    {
        var fit = new FitFile().FileId().Session(5, poolM: 50);
        for (var i = 0; i < 4; i++) fit.Message(101, (2, FitFile.U32, FitFile.Seconds(FitFile.Start) + i * 60), (3, FitFile.U32, 60_000), (12, FitFile.Enum, 1));

        var points = FitTrack.Parse(fit.Build());

        Assert.Equal([0d, 50, 100, 150, 200], points.Select(p => p.DistanceM!.Value));
    }

    [Fact]
    public void Points_before_the_first_fix_and_in_a_tunnel_keep_their_place_in_line()
    {
        var fit = new FitFile().FileId().Session(2)
            .Record(0, distanceM: 0, hr: 100).Record(10, 50, 4, 50, 110).Record(20, distanceM: 100, hr: 120).Record(30, 50.002, 4, 150, 130);

        var points = FitTrack.Parse(fit.Build());

        Assert.Equal([50, 50, 50.001, 50.002], points.Select(p => Math.Round(p.Lat!.Value, 5)));
        Assert.Equal(150, RouteAnalyzer.Analyze(points).Stats.DistanceM);
    }

    [Fact]
    public void Sensors_that_each_write_their_own_message_make_one_point()
    {
        var fit = new FitFile().FileId().Session(2).Record(0, distanceM: 0, hr: 100).Record(0, watts: 200).Record(1, distanceM: 5, hr: 101);

        var points = FitTrack.Parse(fit.Build());

        Assert.Equal(2, points.Count);
        Assert.Equal((100d, 200d), (points[0].Hr!.Value, points[0].PowerW!.Value));
    }

    [Fact]
    public void Bare_gzipped_and_zipped_all_give_the_same_file()
    {
        var fit = FitFile.Ride();

        Assert.Equal(fit, TrackUpload.Unpack(fit));
        Assert.Equal(fit, TrackUpload.Unpack(Gzip(fit)));
        Assert.Equal(fit, TrackUpload.Unpack(Zip(("read me.txt", [1]), ("ride.FIT", fit), ("__MACOSX/._ride.fit", [2]))));
        Assert.Equal(fit, TrackUpload.Unpack(Zip(("ride.fit.gz", Gzip(fit)))));
    }

    [Fact]
    public void The_stored_file_reads_back_to_the_same_points()
    {
        var fit = FitFile.Ride();

        Assert.Equal(FitTrack.Parse(fit), TrackPayload.Points(TrackPayload.Store(fit)));
    }

    [Fact]
    public void What_isnt_a_readable_workout_is_refused_with_the_reason()
    {
        var fit = FitFile.Ride();
        byte[] flipped = [.. fit];
        flipped[500] ^= 0xFF;

        Assert.Equal("The file is empty.", Refusal(() => TrackUpload.Unpack([])));
        Assert.Equal("The file isn't a FIT file.", Refusal(() => TrackUpload.Unpack("just some text in a file"u8.ToArray())));
        Assert.Equal("The zip has no FIT file.", Refusal(() => TrackUpload.Unpack(Zip(("a.txt", [1])))));
        Assert.Equal("The zip has more than one FIT file.", Refusal(() => TrackUpload.Unpack(Zip(("a.fit", fit), ("b.fit", fit)))));
        Assert.Equal("The file is damaged.", Refusal(() => TrackUpload.Unpack(Zip(("a.fit", fit))[..200])));
        Assert.Equal("The file is damaged.", Refusal(() => FitTrack.Parse(flipped)));
        Assert.Equal("The file is damaged.", Refusal(() => FitTrack.Parse(fit[..^100])));
        Assert.Equal("The file isn't a workout.", Refusal(() => FitTrack.Parse(new FitFile().FileId(6).Record(0).Record(1).Build())));
        Assert.Equal("The file holds more than one sport.", Refusal(() => FitTrack.Parse(new FitFile().FileId().Session(5).Session(3).Session(2).Record(0).Record(1).Build())));
        Assert.Equal("The file has no recorded data.", Refusal(() => FitTrack.Parse(new FitFile().FileId().Session(10).Build())));
    }

    [Fact]
    public async Task A_file_that_is_too_large_stops_at_the_limit()
    {
        Assert.Equal("The file is too large.", (await Assert.ThrowsAsync<InvalidTrackException>(() => TrackUpload.Receive(new Endless(), CancellationToken.None))).Message);
        // Small as sent, huge once unpacked.
        var bomb = new byte[FitTrack.MaxBytes + 1];
        Assert.Equal("The file is too large.", Refusal(() => TrackUpload.Unpack(Gzip(bomb))));
        Assert.Equal("The file is too large.", Refusal(() => TrackUpload.Unpack(Zip(("ride.fit", bomb)))));
    }

    [Fact]
    public void A_tiny_message_repeated_without_end_stops_at_the_limit()
    {
        var fit = new FitFile().FileId().Session(2).Define(0, 20, false, (253, FitFile.U32)).Data(0, false, (FitFile.U32, FitFile.Seconds(FitFile.Start))).Define(1, 20, false);
        // One byte each, a second further every time.
        var start = FitFile.Seconds(FitFile.Start);
        fit.Raw([.. Enumerable.Range(1, FitTrack.MaxPoints + 1).Select(i => (byte)(0x80 | 1 << 5 | ((start + i) & 0x1F)))]);

        Assert.Equal("The file is too large.", Refusal(() => FitTrack.Parse(fit.Build())));
    }

    [Fact]
    public void Damaged_bytes_never_do_more_than_refuse_the_file()
    {
        var random = new Random(398);
        var good = new FitFile().FileId().Session(2);
        for (var i = 0; i < 20; i++) good.Record(i, 50, 4, i, 120);
        var file = good.Build();
        for (var round = 0; round < 3000; round++)
        {
            byte[] bad = [.. file];
            for (var n = 0; n < 4; n++) bad[random.Next(14, bad.Length - 2)] = (byte)random.Next(256);
            var crc = FitReader.Crc(bad.AsSpan(0, bad.Length - 2)); // so it isn't the checksum that saves us
            (bad[^2], bad[^1]) = ((byte)crc, (byte)(crc >> 8));
            try { RouteAnalyzer.Analyze(FitTrack.Parse(bad)); }
            catch (InvalidTrackException) { }
        }
    }

    private sealed class Endless : MemoryStream
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) => new(buffer.Length);
    }
}
