# Email

`Squirrel.Email` sends email through MailKit (SMTP) or SendGrid. The provider is chosen when you register the service.

## Registration

| Method | Target | Purpose |
| --- | --- | --- |
| `AddEmailService(configuration, provider, configureOptions)` | `IServiceCollection` | Registers `IEmailSender` for the chosen provider. |

`provider` accepts `EmailProvider.MimKit` (the default) or `EmailProvider.SendGrid`. `configureOptions` receives `EmailOptions`.

## Install

```bash
dotnet add package Squirrel.Email
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);

builder.Services.AddEmailService(builder.Configuration);

var app = builder.Build();
app.Run();
```

## Configuration

`EmailOptions` is bound from the `EmailOptions` section.

| Property | Notes |
| --- | --- |
| `Enable` | Turns email on. |
| `From` | Sender address. |
| `DisplayName` | Sender display name. |
| `MimeKitOptions` | SMTP settings. See below. |
| `SendGridOptions` | SendGrid settings. |

`MimeKitOptions` has `Host`, `Port`, `UserName`, and `Password`. All four are required.

```json
{
  "EmailOptions": {
    "Enable": true,
    "From": "noreply@example.com",
    "MimeKitOptions": {
      "Host": "smtp.example.com",
      "Port": 587,
      "UserName": "smtp-user",
      "Password": "set-from-environment"
    }
  }
}
```

Environment variables use the same keys, for example `EmailOptions__MimeKitOptions__Host`. Keep passwords and API keys in environment variables or a secret store, not in source control.

## Next steps

- [Resiliency](/guide/modules/resiliency) for retry and timeout policies around outbound calls.
