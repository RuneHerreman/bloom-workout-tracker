using System.Text.Json.Serialization;
using Bloom.Application.Contracts.Ports;

namespace Bloom.Infrastructure.GoogleHealth;

/// <param name="RefreshToken">Null when Google didn't send one (it usually doesn't on a refresh).</param>
/// <param name="GrantedScopes">What the person actually ticked on Google's consent screen.</param>
public sealed record GoogleHealthTokens(string AccessToken, string? RefreshToken, DateTime ExpiresAt, IReadOnlyList<string> GrantedScopes);

/// <summary>A workout Google Health recorded, as an activity in Bloom's terms plus what the watch measured.</summary>
/// <param name="Category">A coarse kind: running, cycling, walking, swimming, strength or other.</param>
public sealed record GoogleExerciseSession(SourceActivity Activity, string Category, int? AvgHeartRate, int? Kcal);

/// <summary>Google Health's workouts: what the activity-source side reads, next to the health data the shared port covers.</summary>
public interface IGoogleExerciseReader
{
    /// <summary>Workouts that started on local dates in [from, to), newest first.</summary>
    Task<IReadOnlyList<GoogleExerciseSession>> GetExercises(string accessToken, DateOnly from, DateOnly to, CancellationToken ct = default);
}

// The JSON the Google Health API (v4) and Google's OAuth endpoint send, as far as Bloom reads it.
// int64 values arrive as strings; the serializer options allow reading numbers from strings.

internal sealed record GoogleTokenResponse(
    [property: JsonPropertyName("access_token")] string AccessToken,
    [property: JsonPropertyName("expires_in")] int ExpiresIn,
    [property: JsonPropertyName("refresh_token")] string? RefreshToken,
    [property: JsonPropertyName("scope")] string? Scope
);

internal sealed record GoogleIdentity(string? Name, string? HealthUserId);

internal sealed record GoogleDate(int Year, int Month, int Day)
{
    public DateOnly ToDateOnly() => new(Year, Month, Day);
    public static GoogleDate From(DateOnly d) => new(d.Year, d.Month, d.Day);
}

internal sealed record GoogleTimeOfDay(int Hours = 0, int Minutes = 0, int Seconds = 0, int Nanos = 0);

internal sealed record GoogleCivilDateTime(GoogleDate Date, GoogleTimeOfDay? Time = null);

internal sealed record GoogleCivilTimeInterval(GoogleCivilDateTime Start, GoogleCivilDateTime End);

internal sealed record GoogleDailyRollUpRequest(GoogleCivilTimeInterval Range, int WindowSizeDays, int PageSize, string? PageToken);

internal sealed record GoogleStepsRollupValue(long? CountSum);

/// <param name="ActivityLevel">LIGHT, MODERATE or VIGOROUS.</param>
internal sealed record GoogleActiveMinutesRollup(string? ActivityLevel, long? ActiveMinutesSum);

internal sealed record GoogleActiveMinutesRollupValue(List<GoogleActiveMinutesRollup>? ActiveMinutesRollupByActivityLevel);

internal sealed record GoogleDailyRollupDataPoint(GoogleCivilDateTime? CivilStartTime, GoogleStepsRollupValue? Steps, GoogleActiveMinutesRollupValue? ActiveMinutes = null);

internal sealed record GoogleDailyRollUpResponse(List<GoogleDailyRollupDataPoint>? RollupDataPoints, string? NextPageToken);

internal sealed record GoogleSessionTimeInterval(DateTimeOffset StartTime, string? StartUtcOffset, DateTimeOffset EndTime, string? EndUtcOffset);

internal sealed record GoogleEnergy(double? Kcal);

internal sealed record GoogleWeight(double? Grams);

internal sealed record GoogleNutrientQuantity(string? Nutrient, GoogleWeight? Quantity);

internal sealed record GoogleServing(double? Amount, string? FoodMeasurementUnitDisplayName);

/// <summary>A nutrition-log data point: one food eaten, as any app wrote it (MacroFactor through Health Connect too).</summary>
internal sealed record GoogleNutritionLogDto(
    GoogleSessionTimeInterval? Interval,
    GoogleEnergy? Energy,
    GoogleWeight? TotalCarbohydrate,
    GoogleWeight? TotalFat,
    List<GoogleNutrientQuantity>? Nutrients,
    string? MealType,
    GoogleServing? Serving,
    string? FoodDisplayName);

internal sealed record GoogleSleepStageDto(DateTimeOffset StartTime, DateTimeOffset EndTime, string? Type);

internal sealed record GoogleSleepDto(GoogleSessionTimeInterval? Interval, string? Type, List<GoogleSleepStageDto>? Stages);

internal sealed record GoogleDailyRestingHeartRate(GoogleDate? Date, long? BeatsPerMinute);

internal sealed record GoogleDailyHeartRateVariability(
    GoogleDate? Date,
    double? AverageHeartRateVariabilityMilliseconds,
    double? DeepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds
);

internal sealed record GoogleSampleTime(DateTimeOffset PhysicalTime, string? UtcOffset = null);

internal sealed record GoogleWeightDto(GoogleSampleTime? SampleTime, double? WeightGrams);

internal sealed record GoogleBodyFatDto(GoogleSampleTime? SampleTime, double? Percentage);

internal sealed record GoogleDailyOxygenSaturationDto(GoogleDate? Date, double? AveragePercentage);

internal sealed record GoogleDailyRespiratoryRateDto(GoogleDate? Date, double? BreathsPerMinute);

internal sealed record GoogleDailyVo2MaxDto(GoogleDate? Date, double? Vo2Max);

internal sealed record GoogleHeartRateDto(GoogleSampleTime? SampleTime, long? BeatsPerMinute);

internal sealed record GoogleExerciseMetrics(double? CaloriesKcal, double? DistanceMillimeters, long? AverageHeartRateBeatsPerMinute);

internal sealed record GoogleExerciseDto(
    GoogleSessionTimeInterval? Interval,
    string? ExerciseType,
    string? DisplayName,
    string? ActiveDuration,
    GoogleExerciseMetrics? MetricsSummary
);

internal sealed record GoogleDataPoint(
    string? Name,
    GoogleSleepDto? Sleep,
    GoogleDailyRestingHeartRate? DailyRestingHeartRate,
    GoogleDailyHeartRateVariability? DailyHeartRateVariability,
    GoogleHeartRateDto? HeartRate = null,
    GoogleWeightDto? Weight = null,
    GoogleBodyFatDto? BodyFat = null,
    GoogleDailyOxygenSaturationDto? DailyOxygenSaturation = null,
    GoogleDailyRespiratoryRateDto? DailyRespiratoryRate = null,
    GoogleDailyVo2MaxDto? DailyVo2Max = null,
    GoogleExerciseDto? Exercise = null,
    GoogleNutritionLogDto? NutritionLog = null
);

internal sealed record GoogleListDataPointsResponse(List<GoogleDataPoint>? DataPoints, string? NextPageToken);

internal sealed record GoogleSubscriberConfig(List<string> DataTypes, string SubscriptionCreatePolicy);

internal sealed record GoogleEndpointAuthorization(string? Secret, bool? SecretSet = null);

internal sealed record GoogleSubscriber(string? Name, string? EndpointUri, List<GoogleSubscriberConfig>? SubscriberConfigs, GoogleEndpointAuthorization? EndpointAuthorization);

internal sealed record GoogleListSubscribersResponse(List<GoogleSubscriber>? Subscribers, string? NextPageToken);

internal sealed record GoogleCreateSubscriptionPayload(string User, List<string> DataTypes);
