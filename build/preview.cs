#:sdk Microsoft.NET.Sdk.Web

WebApplication app = WebApplication.CreateBuilder(new WebApplicationOptions { WebRootPath = "../site" }).Build();

app.UseFileServer();
app.Run("http://localhost:8080");
