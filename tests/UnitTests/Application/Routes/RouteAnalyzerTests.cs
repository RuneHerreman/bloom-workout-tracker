using System.IO.Compression;
using System.Text;
using System.Text.Json;
using Bloom.Application.Routes;

namespace UnitTests.Application.Routes;

public sealed class RouteAnalyzerTests
{
    /// <summary>Hour-long run with a one-minute pause, heart rate, cadence and power (tests/Fixtures, shared with the frontend tests).</summary>
    internal static readonly string Fixture = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "run-with-hr.gpx"));

    private static RouteAnalysis AnalyzeFixture() => RouteAnalyzer.Analyze(TrackParser.Parse(Fixture));

    private static void Within1Percent(double expected, double? actual)
    {
        Assert.NotNull(actual);
        Assert.InRange(actual.Value, expected * 0.99, expected * 1.01);
    }

    // The numbers below are what frontend/bloom/src/features/logbook/gpxFixture.test.ts gets from the browser-side
    // parseGpx / parseGpxTrackPoints for the same file: distance 10.446 km, climb 42.6 m, duration 3596 s, avg HR 147.497, max HR 178.
    [Fact]
    public void Stats_match_the_numbers_the_logbook_calculates_in_the_browser_within_one_percent()
    {
        var stats = AnalyzeFixture().Stats;

        Within1Percent(10446.099, stats.DistanceM);
        Within1Percent(42.64, stats.ElevationGainM);
        Within1Percent(3596, stats.ElapsedSeconds);
        Within1Percent(147.497, stats.AvgHr);
        Assert.Equal(178, stats.MaxHr);
    }

    [Fact]
    public void Moving_time_leaves_out_the_pause()
    {
        var stats = AnalyzeFixture().Stats;

        // 15 samples of 4 s were recorded standing still (a minute), plus the first one is the pause's neighbour.
        Assert.InRange(stats.ElapsedSeconds!.Value - stats.MovingSeconds!.Value, 55, 70);
    }

    [Fact]
    public void Cadence_and_power_averages_come_from_the_extensions()
    {
        var stats = AnalyzeFixture().Stats;

        Assert.InRange(stats.AvgCadence!.Value, 150, 175);
        Assert.InRange(stats.AvgPowerW!.Value, 200, 260);
    }

    [Fact]
    public void Streams_are_resampled_to_even_distance_steps_with_every_channel_the_file_has()
    {
        var s = AnalyzeFixture().Streams;

        Assert.InRange(s.Count, 2, RouteAnalyzer.MaxSamples);
        Assert.Equal(s.Count, s.DistanceM.Length);
        Assert.Equal(0, s.DistanceM[0]);
        Assert.Equal(10446.1, s.DistanceM[^1], 0);
        Assert.True(s.DistanceM.Zip(s.DistanceM.Skip(1), (a, b) => b >= a).All(x => x), "distance never goes back");
        Assert.All([s.TimeS, s.EleM, s.SpeedMps], c => Assert.Equal(s.Count, c!.Length));
        Assert.All([s.Hr, s.Cadence, s.PowerW], c => Assert.Equal(s.Count, c!.Length));
        Assert.Equal(0, s.TimeS![0]);
        Assert.Equal(3596, s.TimeS![^1]!.Value, 0);
        Assert.InRange(s.Hr!.Max()!.Value, 170, 180);
    }

    [Fact]
    public void A_track_without_a_clock_or_sensors_has_only_the_channels_it_carries()
    {
        const string xml = """
            <gpx><trk><trkseg>
              <trkpt lat="50.0" lon="4.0"><ele>10</ele></trkpt>
              <trkpt lat="50.001" lon="4.0"><ele>18</ele></trkpt>
              <trkpt lat="50.002" lon="4.0"><ele>14</ele></trkpt>
            </trkseg></trk></gpx>
            """;

        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(xml));

        Assert.Null(analysis.Streams.TimeS);
        Assert.Null(analysis.Streams.Hr);
        Assert.Null(analysis.Streams.SpeedMps);
        Assert.NotNull(analysis.Streams.EleM);
        Assert.Null(analysis.Stats.ElapsedSeconds);
        Assert.Null(analysis.Stats.MovingSeconds);
        Assert.Null(analysis.Stats.AvgHr);
        Assert.Equal(8, analysis.Stats.ElevationGainM);
        Assert.Equal(4, analysis.Stats.ElevationLossM);
        Assert.Equal(222.4, analysis.Stats.DistanceM, 0);
    }

    [Fact]
    public void A_tcx_file_is_read_like_a_gpx()
    {
        const string xml = """
            <TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity><Lap><Track>
              <Trackpoint><Time>2026-05-01T07:00:00Z</Time><Position><LatitudeDegrees>50.0</LatitudeDegrees><LongitudeDegrees>4.0</LongitudeDegrees></Position><AltitudeMeters>10</AltitudeMeters><HeartRateBpm><Value>140</Value></HeartRateBpm></Trackpoint>
              <Trackpoint><Time>2026-05-01T07:01:00Z</Time><Position><LatitudeDegrees>50.002</LatitudeDegrees><LongitudeDegrees>4.0</LongitudeDegrees></Position><AltitudeMeters>14</AltitudeMeters><HeartRateBpm><Value>160</Value></HeartRateBpm></Trackpoint>
            </Track></Lap></Activity></Activities></TrainingCenterDatabase>
            """;

        var stats = RouteAnalyzer.Analyze(TrackParser.Parse(xml)).Stats;

        Assert.Equal(222.4, stats.DistanceM, 0);
        Assert.Equal(60, stats.ElapsedSeconds);
        Assert.Equal(60, stats.MovingSeconds);
        Assert.Equal(4, stats.ElevationGainM);
        Assert.Equal(150, stats.AvgHr);
        Assert.Equal(160, stats.MaxHr);
    }

    [Theory]
    [InlineData("")]
    [InlineData("this is not xml")]
    [InlineData("<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"></trkpt></trkseg></trk></gpx>")]
    [InlineData("<html></html>")]
    [InlineData("<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"")]
    [InlineData("<!DOCTYPE gpx [<!ENTITY x \"y\">]><gpx/>")]
    public void An_unreadable_file_is_an_InvalidTrackException(string xml) =>
        Assert.Throws<InvalidTrackException>(() => TrackParser.Parse(TrackPayload.ToXml(xml.Length == 0 ? "  " : xml)));

    [Fact]
    public void The_stored_file_may_be_gzip_base64_plain_base64_or_raw_xml()
    {
        const string xml = "<gpx/>";
        var bytes = Encoding.UTF8.GetBytes(xml);
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true)) gz.Write(bytes);

        Assert.Equal(xml, TrackPayload.ToXml(Convert.ToBase64String(ms.ToArray())));
        Assert.Equal(xml, TrackPayload.ToXml(Convert.ToBase64String(bytes)));
        Assert.Equal(xml, TrackPayload.ToXml(xml));
        Assert.Throws<InvalidTrackException>(() => TrackPayload.ToXml("%%% not base64 %%%"));
        Assert.Throws<InvalidTrackException>(() => TrackPayload.ToXml(Convert.ToBase64String([0x1f, 0x8b, 1, 2, 3])));
    }

    [Fact]
    public void The_polyline_is_a_short_simplified_copy_of_the_track()
    {
        var polyline = AnalyzeFixture().Polyline!;
        var decoded = PolylineSimplifier.Decode(polyline);
        var raw = TrackParser.Parse(Fixture);

        Assert.InRange(decoded.Count, 10, RouteAnalyzer.MaxPolylinePoints);
        Assert.Equal(raw[0].Lat!.Value, decoded[0].Lat, 4);
        Assert.Equal(raw[^1].Lon!.Value, decoded[^1].Lon, 4);
        Assert.True(polyline.Length < 1500);
    }

    [Fact]
    public void Encoding_round_trips_and_matches_the_documented_example()
    {
        // The worked example from Google's polyline algorithm documentation.
        var encoded = PolylineSimplifier.Encode([(38.5, -120.2), (40.7, -120.95), (43.252, -126.453)]);
        Assert.Equal("_p~iF~ps|U_ulLnnqC_mqNvxq`@", encoded);

        var decoded = PolylineSimplifier.Decode(encoded);
        Assert.Equal(3, decoded.Count);
        Assert.Equal(43.252, decoded[2].Lat, 5);
        Assert.Equal(-126.453, decoded[2].Lon, 5);
    }

    [Fact]
    public void Simplifying_keeps_the_shape_and_loosens_until_it_fits_the_cap()
    {
        // A zig-zag whose every corner is 20 m off the line: at 5 m tolerance all 1001 points matter.
        var zigzag = Enumerable.Range(0, 1001).Select(i => (Lat: 50 + i * 0.0001, Lon: 4 + (i % 2) * 0.0003)).ToList();

        var tight = PolylineSimplifier.Simplify(zigzag, 5, 5000);
        var capped = PolylineSimplifier.Simplify(zigzag, 5, 50);

        Assert.Equal(1001, tight.Count);
        Assert.InRange(capped.Count, 2, 50);
        Assert.Equal(zigzag[0], capped[0]);
        Assert.Equal(zigzag[^1], capped[^1]);
    }

    /// <summary>Acceptance: "a year of polylines for ~300 activities is under 1 MB".</summary>
    [Fact]
    public void A_year_of_three_hundred_long_activities_stays_far_below_one_megabyte_of_polylines()
    {
        var random = new Random(7);
        var routes = new List<RoutePolylineData>();
        for (var i = 0; i < 300; i++)
        {
            // 4000 points of a wandering track: a ride of a few hours, deliberately wigglier than a real road.
            double lat = 51 + random.NextDouble(), lon = 3 + random.NextDouble(), heading = random.NextDouble() * 6;
            var points = new List<TrackPoint>();
            for (var p = 0; p < 4000; p++)
            {
                heading += (random.NextDouble() - 0.5) * 0.4;
                lat += Math.Cos(heading) * 0.00004;
                lon += Math.Sin(heading) * 0.00006;
                points.Add(new TrackPoint(lat, lon, null, null, null, null, null, null));
            }

            var analysis = RouteAnalyzer.Analyze(points);
            routes.Add(new RoutePolylineData(Guid.NewGuid(), new DateTime(2026, 1, 1).AddHours(i * 29), "Road Cycling", analysis.Stats.DistanceM, analysis.Polyline!, 0));
        }

        var json = JsonSerializer.Serialize(new GetRoutePolylinesOutput(routes), JsonSerializerOptions.Web);

        Assert.True(json.Length < 1_000_000, $"{json.Length} bytes");
        Assert.True(json.Length < 500_000, $"{json.Length} bytes: half of the budget is the point");
    }
}
