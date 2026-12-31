using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record UpdateUserPreferencesRequest(
    [FromBody] UpdatePreferencesBody Body,
    [FromServices] IUseCase<UpdateUserPreferencesInput, UpdateUserPreferencesOutput> UseCase,
    HttpContext Context);

public static class UpdateUserPreferencesController
{
    public static async Task<Ok<PreferencesResponse>> Invoke([AsParameters] UpdateUserPreferencesRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var changes = new PreferenceChanges
        {
            CardioModule = b.Modules?.Cardio,
            HealthDataModule = b.Modules?.HealthData,
            NutritionModule = b.Modules?.Nutrition,
            TrainingScienceModule = b.Modules?.TrainingScience,
            GoalsModule = b.Modules?.Goals,
            ProgressPhotosModule = b.Modules?.ProgressPhotos,
            LeaderboardModule = b.Modules?.Leaderboard,
            ProgramsModule = b.Modules?.Programs,
            EverydayActivityModule = b.Modules?.EverydayActivity,
            SickDaysModule = b.Modules?.SickDays,
            Insights = b.Feedback?.Insights,
            MutedInsightTopics = b.Feedback?.MutedInsightTopics,
            Predictions = b.Feedback?.Predictions,
            PrCelebrations = b.Feedback?.PrCelebrations,
            ReadinessCard = b.Feedback?.ReadinessCard,
            LastSessionPlaceholders = b.Feedback?.LastSessionPlaceholders,
            AdjustedWeightSuggestions = b.Feedback?.AdjustedWeightSuggestions,
            ExpenditureEstimate = b.Feedback?.ExpenditureEstimate,
            WeeklyCheckIn = b.Feedback?.WeeklyCheckIn,
            TrainingDayTargets = b.Feedback?.TrainingDayTargets,
            StepAdjustedTargets = b.Feedback?.StepAdjustedTargets,
            NutrientTargets = b.Feedback?.NutrientTargets,
            SubstituteHeartRate = b.Feedback?.SubstituteHeartRate,
            FillHeartRateGaps = b.Feedback?.FillHeartRateGaps,
            SetHeartRate = b.Feedback?.SetHeartRate,
            Vo2MaxEstimate = b.Feedback?.Vo2MaxEstimate,
            CardioFuel = b.Feedback?.CardioFuel,
            EnergyBalance = b.Feedback?.EnergyBalance,
            RecoverySpeed = b.Feedback?.RecoverySpeed,
            SleepTiming = b.Feedback?.SleepTiming,
            UnusualNights = b.Feedback?.UnusualNights,
            LastingChanges = b.Feedback?.LastingChanges,
            ReadinessSwaps = b.Feedback?.ReadinessSwaps,
            PeerComparison = b.Feedback?.PeerComparison,
            TemplateWeightSuggestions = b.Feedback?.TemplateWeightSuggestions,
            SessionRpePrompt = b.Prompts?.SessionRpe,
            ReadinessCheckIn = b.Prompts?.ReadinessCheckIn,
            AskAboutSickDays = b.Prompts?.AskAboutSickDays,
            QuickLog = b.LoggingAids?.QuickLog,
            TrackDistance = b.LoggingAids?.TrackDistance,
            VoiceInput = b.LoggingAids?.VoiceInput,
            EverydayInLogbook = b.LoggingAids?.EverydayInLogbook,
            RecentFoodsFirst = b.LoggingAids?.RecentFoodsFirst,
            DescribeMeal = b.LoggingAids?.DescribeMeal,
            DetailedNutrients = b.LoggingAids?.DetailedNutrients,
            FoodTimelineFrom = b.LoggingAids?.FoodTimelineFrom,
            FoodTimelineTo = b.LoggingAids?.FoodTimelineTo,
            MealsPerDay = b.LoggingAids?.MealsPerDay,
            FoodCountries = b.LoggingAids?.FoodCountries,
            WaterTracking = b.LoggingAids?.WaterTracking,
            WaterGoalMl = b.LoggingAids?.WaterGoalMl,
            LoadStyle = b.LoggingAids?.LoadStyle,
            BackOffPercent = b.LoggingAids?.BackOffPercent,
            WarmUpSets = b.LoggingAids?.WarmUpSets,
            FoodSuggestions = b.Feedback?.FoodSuggestions,
            MealIdeas = b.Feedback?.MealIdeas,
            WeeklyRecapEmail = b.Notifications?.WeeklyRecapEmail,
            MonthlyRecapEmail = b.Notifications?.MonthlyRecapEmail,
            YearInReviewEmail = b.Notifications?.YearInReviewEmail,
            CheckInEmail = b.Notifications?.CheckInEmail,
            GoalReachedNotification = b.Notifications?.GoalReached,
            ConnectionProblemNotification = b.Notifications?.ConnectionProblems,
            HideSensitiveNumbers = b.Privacy?.HideSensitiveNumbers,
            HiddenDashboardCards = b.Dashboard?.HiddenCards,
            PinnedDashboardCards = b.Dashboard?.PinnedCards,
            DashboardCardOrder = b.Dashboard?.CardOrder,
            DashboardRings = b.Dashboard?.Rings,
            DashboardTodayStyle = b.Dashboard?.TodayStyle,
        };
        var output = await request.UseCase.Execute(new UpdateUserPreferencesInput(
            changes, b.Privacy?.ShowOnLeaderboard, request.Context.Request.Headers["X-Time-Zone"].FirstOrDefault(),
            AppLanguage.From(request.Context.Request.Headers.AcceptLanguage)), ct);
        return TypedResults.Ok(PreferencesMapping.ToResponse(output.Preferences, output.ShowOnLeaderboard));
    }
}
