using System.Reflection;

namespace GroupUp;

/// <summary>Works out which server the app talks to.</summary>
public static class ServerAddress
{
    public static Uri Current { get; } = new(FromBuild() ?? ThisComputer());

    /// <summary>The address given with -p:ApiUrl=... when the app was built.</summary>
    private static string? FromBuild()
    {
        var value = typeof(ServerAddress).Assembly
            .GetCustomAttributes<AssemblyMetadataAttribute>()
            .FirstOrDefault(a => a.Key == "ApiUrl")?.Value;
        return string.IsNullOrWhiteSpace(value) ? null : value;
    }

    /// <summary>
    /// The Android emulator reaches your computer at 10.0.2.2. A real Android phone uses
    /// localhost after you run the "Phone: connect to local server" task in VS Code.
    /// </summary>
    private static string ThisComputer()
    {
        var isAndroidEmulator = DeviceInfo.Current.Platform == DevicePlatform.Android
            && DeviceInfo.Current.DeviceType == DeviceType.Virtual;
        return isAndroidEmulator ? "http://10.0.2.2:3000" : "http://localhost:3000";
    }
}
