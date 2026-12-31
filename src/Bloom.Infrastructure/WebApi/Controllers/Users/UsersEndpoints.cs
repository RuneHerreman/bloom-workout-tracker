using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public static class UsersEndpoints
{
    public static RouteGroupBuilder MapUsersEndpoints(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder userGroup = app.MapGroup("/users")
            .WithTags("Users");

        userGroup.MapGet("/register", GetRegistrationOptionsController.Invoke)
            .WithName(nameof(GetRegistrationOptionsController))
            .WithDescription("Whether new accounts can be made on this Bloom.")
            .AllowAnonymous();

        userGroup.MapPost("/register", RegisterUserController.Invoke)
            .WithName(nameof(RegisterUserController))
            .WithDescription("Register a new user. Refused (403) when whoever runs this Bloom closed sign-up.")
            .AllowAnonymous()
            .RequireRateLimiting(AuthRateLimit.PolicyName);

        userGroup.MapPost("/login", LoginUserController.Invoke)
            .WithName(nameof(LoginUserController))
            .WithDescription("Authenticate a user with email and password.")
            .AllowAnonymous()
            .RequireRateLimiting(AuthRateLimit.PolicyName);

        userGroup.MapGet("/password-reset", GetPasswordResetOptionsController.Invoke)
            .WithName(nameof(GetPasswordResetOptionsController))
            .WithDescription("Whether this Bloom can mail a password reset link.")
            .AllowAnonymous();

        userGroup.MapPost("/password-reset", RequestPasswordResetController.Invoke)
            .WithName(nameof(RequestPasswordResetController))
            .WithDescription("Ask for a password reset link by email. Answers the same whether or not the address has an account.")
            .AllowAnonymous()
            .RequireRateLimiting(AuthRateLimit.PolicyName);

        userGroup.MapPost("/password-reset/check", CheckPasswordResetController.Invoke)
            .WithName(nameof(CheckPasswordResetController))
            .WithDescription("Whether a password reset link still works.")
            .AllowAnonymous()
            .RequireRateLimiting(AuthRateLimit.PolicyName);

        userGroup.MapPost("/password-reset/complete", ResetPasswordController.Invoke)
            .WithName(nameof(ResetPasswordController))
            .WithDescription("Choose a new password with a reset link. Ends every session; the link works once.")
            .AllowAnonymous()
            .RequireRateLimiting(AuthRateLimit.PolicyName);

        // Only reached from the link in a recap email, so it stays out of the published API.
        userGroup.MapPost("/recap-emails/unsubscribe", UnsubscribeFromRecapEmailsController.Invoke)
            .ExcludeFromDescription()
            .AllowAnonymous()
            .RequireRateLimiting(AuthRateLimit.PolicyName);

        userGroup.MapPost("/logout", LogoutUserController.Invoke)
            .WithName(nameof(LogoutUserController))
            .WithDescription("Clear the auth cookie and end the session.")
            .RequireAuthorization();

        userGroup.MapGet("/me", GetCurrentUserController.Invoke)
            .WithName(nameof(GetCurrentUserController))
            .WithDescription("Get the currently authenticated user's profile.")
            .RequireAuthorization();

        userGroup.MapPut("/me", UpdateUserInfoController.Invoke)
            .WithName(nameof(UpdateUserInfoController))
            .WithDescription("Update the authenticated user's profile (full overwrite).")
            .RequireAuthorization();

        userGroup.MapDelete("/me", DeleteUserController.Invoke)
            .WithName(nameof(DeleteUserController))
            .WithDescription("Delete the authenticated user. Cascades to their templates and logs.")
            .RequireAuthorization()
            .SessionOnly();

        userGroup.MapPost("/me/change-password", ChangeUserPasswordController.Invoke)
            .WithName(nameof(ChangeUserPasswordController))
            .WithDescription("Change the authenticated user's password. Requires the current password.")
            .RequireAuthorization()
            .SessionOnly();

        userGroup.MapPut("/me/technical-points", UpdateTechnicalPointsController.Invoke)
            .WithName(nameof(UpdateTechnicalPointsController))
            .WithDescription("Update the authenticated user's technical points notes.")
            .RequireAuthorization();

        userGroup.MapPut("/me/gear", UpdateUserGearController.Invoke)
            .WithName(nameof(UpdateUserGearController))
            .WithDescription("Update the authenticated user's gear list (full overwrite).")
            .RequireAuthorization();

        userGroup.MapPut("/me/gear/icon", UpdateGearIconController.Invoke)
            .WithName(nameof(UpdateGearIconController))
            .WithDescription("Pick the icon for one gear item, or clear it to use the one guessed from its name.")
            .RequireAuthorization();

        userGroup.MapPut("/me/gear/limit", UpdateGearLimitController.Invoke)
            .WithName(nameof(UpdateGearLimitController))
            .WithDescription("Set after how many kilometres one gear item is due for replacement (0: never), or clear it to use the usual limit of its kind.")
            .RequireAuthorization();

        userGroup.MapPost("/me/gear/rename", RenameUserGearController.Invoke)
            .WithName(nameof(RenameUserGearController))
            .WithDescription("Rename one gear item in the gear list and on every logged workout and template that uses it.")
            .RequireAuthorization();

        userGroup.MapPut("/me/sex", UpdateUserSexController.Invoke)
            .WithName(nameof(UpdateUserSexController))
            .WithDescription("Set or clear the authenticated user's sex (Male/Female), used for resting-energy estimates.")
            .RequireAuthorization();

        userGroup.MapGet("/me/heart-rate-zones", GetHeartRateZonesController.Invoke)
            .WithName(nameof(GetHeartRateZonesController))
            .WithDescription("The authenticated user's five heart-rate zones (null until set), plus what their data suggests for max and resting heart rate.")
            .RequireAuthorization();

        userGroup.MapPut("/me/heart-rate-zones", UpdateHeartRateZonesController.Invoke)
            .WithName(nameof(UpdateHeartRateZonesController))
            .WithDescription("Set the heart-rate zones from a method (max HR, heart-rate reserve or LTHR) and its figures; bounds are calculated unless given. Time in zone is recounted for every activity in the background.")
            .RequireAuthorization();

        userGroup.MapDelete("/me/heart-rate-zones", ClearHeartRateZonesController.Invoke)
            .WithName(nameof(ClearHeartRateZonesController))
            .WithDescription("Remove the heart-rate zones; the time in zone stored on activities is dropped in the background.")
            .RequireAuthorization();

        userGroup.MapGet("/me/preferences", GetUserPreferencesController.Invoke)
            .WithName(nameof(GetUserPreferencesController))
            .WithDescription("Every setting of the authenticated user: modules, feedback, prompts, logging aids, notifications and privacy.")
            .RequireAuthorization();

        userGroup.MapPatch("/me/preferences", UpdateUserPreferencesController.Invoke)
            .WithName(nameof(UpdateUserPreferencesController))
            .WithDescription("Change some settings; the ones left out stay as they are. Unknown settings are rejected. Turning something off never deletes data.")
            .RequireAuthorization();

        userGroup.MapPut("/me/leaderboard-visibility", UpdateLeaderboardVisibilityController.Invoke)
            .WithName(nameof(UpdateLeaderboardVisibilityController))
            .WithDescription("Choose whether the authenticated user appears on the monthly leaderboard for other users.")
            .RequireAuthorization();

        return userGroup;
    }
}
