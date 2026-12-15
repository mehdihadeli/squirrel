# Squirrel.Email

Email sender abstraction with two providers: MailKit (SMTP, default) and SendGrid.

## Install

```bash
dotnet add package Squirrel.Email
```

## Register

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddEmailService(builder.Configuration);
```

To use SendGrid:

```csharp
builder.Services.AddEmailService(builder.Configuration, EmailProvider.SendGrid);
```

`AddEmailService` takes these parameters:

| Parameter | Default | Purpose |
| --- | --- | --- |
| `configuration` | none | Configuration used to bind `EmailOptions`. |
| `provider` | `EmailProvider.MimKit` | `EmailProvider.MimKit` for SMTP, `EmailProvider.SendGrid` for SendGrid. |
| `configureOptions` | `null` | Overrides `EmailOptions` after binding. |

Inject the email service into handlers. Keep credentials in configuration or a secret store, not in source control.

## Configuration

`EmailOptions` is bound from the `EmailOptions` section. Environment variables use `__` between levels, for example `EmailOptions__MimeKitOptions__Host`.

| Property | Default | Purpose |
| --- | --- | --- |
| `From` | none | Sender address. |
| `DisplayName` | none | Sender display name. |
| `MimeKitOptions:Host` | none | SMTP host (MailKit provider). |
| `MimeKitOptions:Port` | none | SMTP port (MailKit provider). |
| `MimeKitOptions:UserName` | none | SMTP user name (MailKit provider). |
| `MimeKitOptions:Password` | none | SMTP password (MailKit provider). Store in a secret store. |
| `SendGridOptions:ApiKey` | none | SendGrid API key (SendGrid provider). Store in a secret store. |
| `Enable` | n/a | Defined but not read by the package. |

```json
{
  "EmailOptions": {
    "From": "noreply@example.com",
    "DisplayName": "Example",
    "MimeKitOptions": {
      "Host": "smtp.example.com",
      "Port": 587
    }
  }
}
```
