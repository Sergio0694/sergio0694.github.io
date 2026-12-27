#:sdk Microsoft.NET.Sdk.Web

WebApplication app = WebApplication.CreateBuilder(new WebApplicationOptions { WebRootPath = "../site" }).Build();

// Without this a browser may keep showing an older copy of a file that was just edited.
app.Use((context, next) => { context.Response.Headers.CacheControl = "no-cache"; return next(); });
app.UseFileServer();
app.Run("http://localhost:8080");
