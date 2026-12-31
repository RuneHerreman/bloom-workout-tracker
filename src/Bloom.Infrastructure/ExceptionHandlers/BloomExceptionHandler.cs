using Bloom.Infrastructure.WebApi;
using Bloom.Shared.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Bloom.Infrastructure.ExceptionHandlers;

public sealed class BloomExceptionHandler : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        if (exception is TooManyAttemptsException tooMany)
        {
            await AuthRateLimit.WriteTooMany(httpContext, tooMany.RetryAfter, cancellationToken);
            return true;
        }

        var (status, detail) = Classify(exception);

        if (status == 0) return false;

        httpContext.Response.StatusCode = status;
        await httpContext.Response.WriteAsJsonAsync(
            new ProblemDetails { Status = status, Title = ToTitle(status), Detail = detail },
            cancellationToken);

        return true;
    }

    /// <summary>
    /// The status and the words a caller gets for an exception; (0, null) for one that isn't ours to explain.
    /// Shared with the MCP server, so the assistant hears the same as the app.
    /// </summary>
    public static (int Status, string? Detail) Classify(Exception exception) => exception switch
    {
        UserAlreadyExistsException e => (StatusCodes.Status409Conflict, e.Message),
        RegistrationClosedException e => (StatusCodes.Status403Forbidden, e.Message),

        // Not a 409: that reads as "refused for good" to whoever sends it again later (the offline outbox).
        ConcurrentChangeException e => (StatusCodes.Status503ServiceUnavailable, e.Message),

        // Unique constraint violation (e.g. two concurrent registrations racing past the exists-check)
        DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } }
            => (StatusCodes.Status409Conflict, "Resource already exists."),

        ExerciseAlreadyExistsException e => (StatusCodes.Status409Conflict, e.Message),
        InvalidCredentialsException e => (StatusCodes.Status401Unauthorized, e.Message),
        UnauthenticatedException => (StatusCodes.Status401Unauthorized, "Not authenticated."),
        InvalidWorkoutTemplateException e => (StatusCodes.Status400BadRequest, e.Message),

        // Unify not-found and access-denied → same 404 to prevent resource enumeration
        UserNotFoundException
            or UserAccessDeniedException
            or ExerciseNotFoundException
            or ExerciseAccessDeniedException
            or LoggedWorkoutNotFoundException
            or LoggedWorkoutAccessDeniedException
            or WorkoutTemplateNotFoundException
            or WorkoutTemplateAccessDeniedException
            or ActivitySourceNotConnectedException
            or InboxActivityNotFoundException
            or ImportBatchNotFoundException
            or BodyMeasurementNotFoundException
            or AccessTokenNotFoundException
            or RouteNotFoundException
            or HealthSourceNotConnectedException
            or FoodNotFoundException
            or FoodEntryNotFoundException
            or SavedMealNotFoundException
            or TrainingProgramNotFoundException
            or CheckInNotFoundException
            or SickPeriodNotFoundException
            or InjuryNotFoundException
            or GoalNotFoundException => (StatusCodes.Status404NotFound, "Resource not found."),

        RouteUnprocessableException e => (StatusCodes.Status422UnprocessableEntity, e.Message),

        HealthSourceReconnectRequiredException e => (StatusCodes.Status409Conflict, e.Message),
        HealthSourceApiException => (StatusCodes.Status502BadGateway, "The connected app refused the request; try again later."),

        PasswordResetLinkInvalidException e => (StatusCodes.Status410Gone, e.Message),
        EmailNotConfiguredException e => (StatusCodes.Status409Conflict, e.Message),
        EmailDeliveryException => (StatusCodes.Status502BadGateway, "The mail server didn't accept the email. Check the SMTP settings and the server log."),

        HealthDataOffException e => (StatusCodes.Status409Conflict, e.Message),
        InboxActivityConflictException e => (StatusCodes.Status409Conflict, e.Message),
        CheckInConflictException e => (StatusCodes.Status409Conflict, e.Message),
        BarcodeTakenException e => (StatusCodes.Status409Conflict, e.Message),
        NutritionModuleOffException e => (StatusCodes.Status409Conflict, e.Message),
        GoalsModuleOffException e => (StatusCodes.Status409Conflict, e.Message),
        SickDaysOffException e => (StatusCodes.Status409Conflict, e.Message),
        CardioModuleOffException e => (StatusCodes.Status409Conflict, e.Message),
        TrackFileConflictException e => (StatusCodes.Status409Conflict, e.Message),

        ActivitySourceAccessRevokedException => (StatusCodes.Status409Conflict, exception.Message),
        ActivitySourceKeyRefusedException e => (StatusCodes.Status400BadRequest, e.Message),
        ActivitySourceRateLimitedException => (StatusCodes.Status429TooManyRequests, "The connected app's rate limit was reached; try again later."),

        BloomGeneralException e => (StatusCodes.Status400BadRequest, e.Message),

        // A body that doesn't bind (malformed JSON, unknown property, bad enum value). In Development
        // minimal APIs throw this instead of answering 400 themselves.
        BadHttpRequestException e => (e.StatusCode, "The request body is invalid."),

        _ => (0, null)
    };

    private static string ToTitle(int status) => status switch
    {
        StatusCodes.Status400BadRequest => "Bad Request",
        StatusCodes.Status401Unauthorized => "Unauthorized",
        StatusCodes.Status403Forbidden => "Forbidden",
        StatusCodes.Status404NotFound => "Not Found",
        StatusCodes.Status409Conflict => "Conflict",
        StatusCodes.Status502BadGateway => "Bad Gateway",
        StatusCodes.Status503ServiceUnavailable => "Service Unavailable",
        _ => "Error"
    };
}
