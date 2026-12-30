namespace UnitTests.Infrastructure.GoogleHealth;

/// <summary>
/// Google Health API v4 responses the adapter is tested against. Built from the shapes in the API reference
/// (developers.google.com/health/reference/rest/v4: DataPoint, Sleep, DailyRestingHeartRate,
/// DailyHeartRateVariability, dailyRollUp, getIdentity). Replace with responses recorded from a real account
/// when one is available; the tests shouldn't need to change.
/// </summary>
internal static class GoogleHealthResponses
{
    public const string Token = """
        {"access_token":"ya29.access","expires_in":3599,"refresh_token":"1//refresh","scope":"https://www.googleapis.com/auth/googlehealth.sleep.readonly https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly","token_type":"Bearer"}
        """;

    public const string Identity = """
        {"name":"users/me/identity","legacyUserId":"ABC123xyz","healthUserId":"a1b2c3-google-user"}
        """;

    public const string StepsRollUpPage1 = """
        {
          "rollupDataPoints": [
            {"civilStartTime":{"date":{"year":2026,"month":3,"day":7},"time":{}},"civilEndTime":{"date":{"year":2026,"month":3,"day":8},"time":{}},"steps":{"countSum":"10432"}},
            {"civilStartTime":{"date":{"year":2026,"month":3,"day":8},"time":{}},"civilEndTime":{"date":{"year":2026,"month":3,"day":9},"time":{}},"steps":{"countSum":"8120"}}
          ],
          "nextPageToken": "page-2"
        }
        """;

    public const string StepsRollUpPage2 = """
        {"rollupDataPoints":[{"civilStartTime":{"date":{"year":2026,"month":3,"day":9}},"steps":{"countSum":"0"}},{"civilStartTime":{"date":{"year":2026,"month":3,"day":10}},"steps":{}}]}
        """;

    /// <summary>In the shape of the API's own description (ActiveMinutesRollupValue): a full day, one with only light, and one nothing was worn.</summary>
    public const string ActiveMinutesRollUp = """
        {"rollupDataPoints":[
          {"civilStartTime":{"date":{"year":2026,"month":3,"day":7}},"activeMinutes":{"activeMinutesRollupByActivityLevel":[
            {"activityLevel":"LIGHT","activeMinutesSum":"210"},{"activityLevel":"MODERATE","activeMinutesSum":"25"},{"activityLevel":"VIGOROUS","activeMinutesSum":"12"}]}},
          {"civilStartTime":{"date":{"year":2026,"month":3,"day":8}},"activeMinutes":{"activeMinutesRollupByActivityLevel":[{"activityLevel":"LIGHT","activeMinutesSum":"95"}]}},
          {"civilStartTime":{"date":{"year":2026,"month":3,"day":9}},"activeMinutes":{}},
          {"civilStartTime":{"date":{"year":2026,"month":3,"day":10}}}
        ]}
        """;

    public const string Sleep = """
        {
          "dataPoints": [
            {
              "name": "users/a1b2c3-google-user/dataTypes/sleep/dataPoints/4815162342",
              "dataSource": {"platform": "FITBIT"},
              "sleep": {
                "interval": {"startTime":"2026-03-07T22:15:00Z","startUtcOffset":"3600s","endTime":"2026-03-08T05:45:00Z","endUtcOffset":"3600s"},
                "type": "STAGES",
                "stages": [
                  {"startTime":"2026-03-07T22:15:00Z","startUtcOffset":"3600s","endTime":"2026-03-08T01:15:00Z","endUtcOffset":"3600s","type":"LIGHT"},
                  {"startTime":"2026-03-08T01:15:00Z","startUtcOffset":"3600s","endTime":"2026-03-08T02:30:00Z","endUtcOffset":"3600s","type":"DEEP"},
                  {"startTime":"2026-03-08T02:30:00Z","startUtcOffset":"3600s","endTime":"2026-03-08T02:45:00Z","endUtcOffset":"3600s","type":"AWAKE"},
                  {"startTime":"2026-03-08T02:45:00Z","startUtcOffset":"3600s","endTime":"2026-03-08T05:45:00Z","endUtcOffset":"3600s","type":"REM"}
                ],
                "summary": {}
              }
            },
            {"name": "users/a1b2c3-google-user/dataTypes/sleep/dataPoints/broken", "sleep": {"type": "CLASSIC"}}
          ]
        }
        """;

    public const string RestingHeartRate = """
        {"dataPoints":[
          {"dailyRestingHeartRate":{"date":{"year":2026,"month":3,"day":7},"beatsPerMinute":"54","dailyRestingHeartRateMetadata":{"calculationMethod":"WITH_SLEEP"}}},
          {"dailyRestingHeartRate":{"date":{"year":2026,"month":3,"day":8},"beatsPerMinute":"52"}}
        ]}
        """;

    public const string Hrv = """
        {"dataPoints":[
          {"dailyHeartRateVariability":{"date":{"year":2026,"month":3,"day":7},"averageHeartRateVariabilityMilliseconds":61.37,"nonRemHeartRateBeatsPerMinute":"55"}},
          {"dailyHeartRateVariability":{"date":{"year":2026,"month":3,"day":8},"deepSleepRootMeanSquareOfSuccessiveDifferencesMilliseconds":70.04}},
          {"dailyHeartRateVariability":{"date":{"year":2026,"month":3,"day":9},"entropy":2.1}}
        ]}
        """;
}
