namespace GroupUp;

public partial class MainPage : ContentPage
{
    public MainPage(AppBridge bridge)
    {
        InitializeComponent();
        // Makes AppBridge's public methods callable from JavaScript.
        AppView.SetInvokeJavaScriptTarget(bridge);
    }

    /// <summary>Android's back button moves back inside the app. app.js decides when to close it.</summary>
    protected override bool OnBackButtonPressed()
    {
        AppView.SendRawMessage("back");
        return true;
    }
}
