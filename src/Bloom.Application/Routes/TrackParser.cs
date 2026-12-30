using System.Globalization;
using System.Xml;
using System.Xml.Linq;

namespace Bloom.Application.Routes;

/// <summary>One sample of a recorded track. A track has a position at every point or, without GPS, at none.</summary>
/// <param name="DistanceM">How far the device says it was by then, at every point or at none; without it the positions are measured.</param>
public sealed record TrackPoint(
    double? Lat, double? Lon, double? EleM, DateTime? Time,
    double? Hr, double? Cadence, double? PowerW, double? SpeedMps, double? DistanceM = null);

/// <summary>
/// Reads a GPX or TCX file into points, in file order. Pure and defensive: DTDs are refused, points without a valid
/// position are skipped (as the logbook's parser does), and anything unreadable becomes an <see cref="InvalidTrackException"/>.
/// </summary>
public static class TrackParser
{
    public static IReadOnlyList<TrackPoint> Parse(string xml)
    {
        XDocument doc;
        try
        {
            var settings = new XmlReaderSettings
            {
                DtdProcessing = DtdProcessing.Prohibit,
                XmlResolver = null,
                MaxCharactersInDocument = TrackPayload.MaxXmlBytes,
            };
            using var reader = XmlReader.Create(new StringReader(xml), settings);
            doc = XDocument.Load(reader);
        }
        catch (XmlException) { throw new InvalidTrackException("The file isn't valid XML."); }

        var root = doc.Root?.Name.LocalName;
        var points = root switch
        {
            "gpx" => ParseGpx(doc),
            "TrainingCenterDatabase" => ParseTcx(doc),
            _ => throw new InvalidTrackException("The file isn't GPX, TCX or FIT."),
        };

        if (points.Count < 2) throw new InvalidTrackException("The file has fewer than two track points.");
        return points;
    }

    private static List<TrackPoint> ParseGpx(XDocument doc)
    {
        var points = new List<TrackPoint>();
        foreach (var pt in doc.Descendants().Where(e => e.Name.LocalName == "trkpt"))
        {
            if (!Position(Number(pt.Attribute("lat")?.Value), Number(pt.Attribute("lon")?.Value), out var lat, out var lon)) continue;

            points.Add(new TrackPoint(
                lat, lon,
                Number(Child(pt, "ele")),
                Time(Child(pt, "time")),
                Extension(pt, "hr", "heartrate"),
                Extension(pt, "cad", "cadence", "runcadence"),
                Extension(pt, "watt", "watts", "power", "PowerInWatts"),
                Extension(pt, "speed")));
        }
        return points;
    }

    private static List<TrackPoint> ParseTcx(XDocument doc)
    {
        var points = new List<TrackPoint>();
        foreach (var pt in doc.Descendants().Where(e => e.Name.LocalName == "Trackpoint"))
        {
            if (!Position(Number(Deep(pt, "LatitudeDegrees")), Number(Deep(pt, "LongitudeDegrees")), out var lat, out var lon)) continue;

            var hr = pt.Elements().FirstOrDefault(e => e.Name.LocalName == "HeartRateBpm");
            points.Add(new TrackPoint(
                lat, lon,
                Number(Child(pt, "AltitudeMeters")),
                Time(Child(pt, "Time")),
                Number(hr is null ? null : Child(hr, "Value")),
                Number(Child(pt, "Cadence")) ?? Extension(pt, "RunCadence"),
                Extension(pt, "Watts"),
                Extension(pt, "Speed")));
        }
        return points;
    }

    private static bool Position(double? lat, double? lon, out double latitude, out double longitude)
    {
        latitude = lat ?? 0;
        longitude = lon ?? 0;
        return lat is >= -90 and <= 90 && lon is >= -180 and <= 180;
    }

    private static string? Child(XElement parent, string name) =>
        parent.Elements().FirstOrDefault(e => e.Name.LocalName == name)?.Value;

    private static string? Deep(XElement parent, string name) =>
        parent.Descendants().FirstOrDefault(e => e.Name.LocalName == name)?.Value;

    /// <summary>First of the named values found anywhere below the point (sensor data lives in vendor extensions).</summary>
    private static double? Extension(XElement pt, params string[] names)
    {
        foreach (var name in names)
            if (Number(Deep(pt, name)) is { } value) return value;
        return null;
    }

    private static double? Number(string? text) =>
        double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && double.IsFinite(value) ? value : null;

    private static DateTime? Time(string? text) =>
        DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var t)
            ? t.UtcDateTime
            : null;
}
