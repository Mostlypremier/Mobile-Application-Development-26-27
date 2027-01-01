using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace GroupUp;

/// <summary>
/// What the JavaScript interface can ask the phone to do. Every public method here can be
/// called from js/api.js, so keep the list short and check what comes in.
///
/// Requests to the server go through C# for two reasons: the sign-in token stays in the
/// phone's secure storage and never enters the web page, and the page itself needs no
/// permission to contact other addresses.
/// </summary>
public sealed class AppBridge(HttpClient http)
{
    private const string TokenKey = "session";
    private const int Offline = 0;
    private const int Cancelled = -1;

    private string? _token;
    private bool _tokenLoaded;

    private static string ExportPath => Path.Combine(FileSystem.CacheDirectory, "groupup-data.json");

    // ---------- called from JavaScript ----------

    /// <summary>Sends a request and returns {"status": 200, "body": ...} as JSON.</summary>
    public async Task<string> Api(string method, string path, string body)
    {
        var content = string.IsNullOrEmpty(body) ? null : new StringContent(body, Encoding.UTF8, "application/json");
        var (status, json) = await Send(new HttpMethod(method), path, content);

        if (json is JsonObject reply && reply["token"] is JsonNode token)
        {
            await SaveToken(token.GetValue<string>());
            reply.Remove("token"); // the page never sees it
        }

        var signedOut = status == (int)HttpStatusCode.OK
            && (path == "/api/auth/logout" || (method == "DELETE" && path == "/api/me"));
        var expired = status == (int)HttpStatusCode.Unauthorized && !path.StartsWith("/api/auth/", StringComparison.Ordinal);
        if (signedOut || expired)
        {
            ForgetPlayer();
        }

        return Reply(status, json);
    }

    /// <summary>Opens the phone's photo picker and uploads the chosen picture.</summary>
    public async Task<string> PickAvatar()
    {
        try
        {
            var photos = await MainThread.InvokeOnMainThreadAsync(() => MediaPicker.Default.PickPhotosAsync(new MediaPickerOptions
            {
                Title = "Choose a profile picture",
                SelectionLimit = 1,
                MaximumWidth = 512,
                MaximumHeight = 512,
                CompressionQuality = 85,
                RotateImage = true,
                PreserveMetaData = false, // leaves out where the photo was taken
            }));

            var photo = photos?.FirstOrDefault();
            if (photo is null)
            {
                return Reply(Cancelled, null);
            }

            using var stream = await photo.OpenReadAsync();
            var content = new StreamContent(stream);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
            var (status, json) = await Send(HttpMethod.Put, "/api/me/avatar", content);
            return Reply(status, json);
        }
        catch (Exception error) when (error is PermissionException or FeatureNotSupportedException or IOException)
        {
            return Reply(400, new JsonObject { ["error"] = "That picture could not be opened. Check the app's photo permission in Settings." });
        }
    }

    /// <summary>Fetches a profile picture as a data: address the page can show.</summary>
    public async Task<string> GetImage(string path)
    {
        if (!path.StartsWith("/api/avatars/", StringComparison.Ordinal))
        {
            return string.Empty;
        }

        try
        {
            using var response = await http.GetAsync(path);
            if (!response.IsSuccessStatusCode)
            {
                return string.Empty;
            }

            var bytes = await response.Content.ReadAsByteArrayAsync();
            return $"data:{response.Content.Headers.ContentType?.MediaType};base64,{Convert.ToBase64String(bytes)}";
        }
        catch (Exception error) when (IsConnectionProblem(error))
        {
            return string.Empty;
        }
    }

    public Task CopyText(string encodedText) =>
        MainThread.InvokeOnMainThreadAsync(() => Clipboard.Default.SetTextAsync(Uri.UnescapeDataString(encodedText)));

    /// <summary>Saves the player's data to a file and opens the phone's share sheet.</summary>
    public async Task ShareMyData(string title)
    {
        var (status, json) = await Send(HttpMethod.Get, "/api/me/export", null);
        if (status != (int)HttpStatusCode.OK || json is null)
        {
            return;
        }

        await File.WriteAllTextAsync(ExportPath, json.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        await MainThread.InvokeOnMainThreadAsync(() =>
            Share.Default.RequestAsync(new ShareFileRequest { Title = title, File = new ShareFile(ExportPath) }));
    }

    public void CloseApp() => MainThread.BeginInvokeOnMainThread(() => Application.Current?.Quit());

    // ---------- helpers ----------

    private async Task<(int Status, JsonNode? Body)> Send(HttpMethod method, string path, HttpContent? content)
    {
        // Only ever this app's own API, whatever the page asks for.
        if (!path.StartsWith("/api/", StringComparison.Ordinal))
        {
            return (400, null);
        }

        using var request = new HttpRequestMessage(method, path) { Content = content };
        request.Headers.Add("X-Client", "native");
        if (await LoadToken() is { Length: > 0 } token)
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        try
        {
            using var response = await http.SendAsync(request);
            var text = await response.Content.ReadAsStringAsync();
            return ((int)response.StatusCode, text.Length == 0 ? null : JsonNode.Parse(text));
        }
        catch (Exception error) when (IsConnectionProblem(error))
        {
            return (Offline, null);
        }
    }

    // JsonException: something other than our server answered, such as a Wi-Fi sign-in page.
    private static bool IsConnectionProblem(Exception error) =>
        error is HttpRequestException or OperationCanceledException or IOException or WebException or JsonException;

    private static string Reply(int status, JsonNode? body) =>
        new JsonObject { ["status"] = status, ["body"] = body }.ToJsonString();

    private async Task<string?> LoadToken()
    {
        if (_tokenLoaded)
        {
            return _token;
        }

        try
        {
            _token = await SecureStorage.Default.GetAsync(TokenKey);
        }
        catch (Exception)
        {
            // The key can become unreadable, for example after restoring a backup. Sign in again.
            SecureStorage.Default.RemoveAll();
        }

        _tokenLoaded = true;
        return _token;
    }

    private async Task SaveToken(string token)
    {
        _token = token;
        _tokenLoaded = true;
        await SecureStorage.Default.SetAsync(TokenKey, token);
    }

    private void ForgetPlayer()
    {
        _token = null;
        _tokenLoaded = true;
        SecureStorage.Default.Remove(TokenKey);
        File.Delete(ExportPath);
    }
}
