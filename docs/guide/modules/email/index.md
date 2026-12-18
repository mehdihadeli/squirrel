---
title: Email
description: Send HTML email from Squirrel services through SMTP (MailKit) or SendGrid, with configuration, usage scenarios and the behaviors to know before relying on it in production.
---

# Email

`Squirrel.Email` exposes a small `IEmailSender` abstraction with two implementations: SMTP through MailKit and SendGrid through its API. You choose the provider when you register the service.

## At a glance

- **Package:** `Squirrel.Email`
- **Namespaces:** `Squirrel.Email`, `Squirrel.Email.Options`
- **Install:** `dotnet add package Squirrel.Email`
- **Registration:** `services.AddEmailService(configuration, provider, configureOptions)`
- **Options:** `EmailOptions` (section `EmailOptions`)
- **Key types:** `IEmailSender`, `EmailObject`, `EmailProvider`, `MailKitEmailSender`, `SendGridEmailSender`
- **Related:** [Resiliency](/guide/modules/resiliency), [Core events](/guide/modules/core/events)

## Registration

```csharp
public static IServiceCollection AddEmailService(
    this IServiceCollection services,
    IConfiguration configuration,
    EmailProvider provider = EmailProvider.MimKit,
    Action<EmailOptions>? configureOptions = null)
```

| Argument | Meaning |
| --- | --- |
| `provider` | `EmailProvider.MimKit` (default, SMTP) or `EmailProvider.SendGrid`. |
| `configureOptions` | Code-based option overrides. |

`IEmailSender` is registered as a singleton with `TryAddSingleton`, so a sender you registered earlier wins. This is the hook for replacing the implementation in tests.

```csharp
builder.Services.AddEmailService(builder.Configuration);                          // SMTP
builder.Services.AddEmailService(builder.Configuration, EmailProvider.SendGrid);  // SendGrid
```

## Sending

```csharp
public sealed class WelcomeEmailHandler(IEmailSender email) : IEventHandler<UserRegistered>
{
    public Task Handle(UserRegistered notification, CancellationToken ct) =>
        email.SendAsync(new EmailObject(
            receiverEmail: notification.Email,
            subject: "Welcome",
            mailBody: "<h1>Welcome aboard</h1>"));
}
```

`EmailObject` validates its input: receiver, subject and sender cannot be null or whitespace, and the body cannot be null. Two constructors exist:

| Constructor | Sender used |
| --- | --- |
| `(receiverEmail, subject, mailBody)` | `EmailOptions:From` |
| `(receiverEmail, senderEmail, subject, mailBody)` | The explicit sender. |

The body is sent as **HTML** by both providers.

## Options

| Setting | Env variable | Notes |
| --- | --- | --- |
| `EmailOptions:From` | `EmailOptions__From` | Default sender address. |
| `EmailOptions:DisplayName` | `EmailOptions__DisplayName` | Declared, not read by the senders. |
| `EmailOptions:Enable` | `EmailOptions__Enable` | Declared, not read by the senders. |
| `EmailOptions:MimeKitOptions:Host` | `EmailOptions__MimeKitOptions__Host` | SMTP host. Required. |
| `EmailOptions:MimeKitOptions:Port` | `EmailOptions__MimeKitOptions__Port` | SMTP port. Required. The connection uses STARTTLS. |
| `EmailOptions:MimeKitOptions:UserName` | `EmailOptions__MimeKitOptions__UserName` | Required. |
| `EmailOptions:MimeKitOptions:Password` | `EmailOptions__MimeKitOptions__Password` | Required. |
| `EmailOptions:SendGridOptions:ApiKey` | `EmailOptions__SendGridOptions__ApiKey` | SendGrid API key. |

```json
{
  "EmailOptions": {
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

> [!CAUTION]
> Keep the SMTP password and SendGrid key in environment variables, user secrets or a secret store, not in `appsettings.json` under source control.

## Behaviors to know

> [!WARNING]
> - **`configureOptions` is not seen by the senders.** When you pass it, the module registers it as a named options instance (`EmailOptions` name), but both senders inject the default, unnamed `IOptions<EmailOptions>`. Use configuration values for the sender settings, or register `services.Configure<EmailOptions>(...)` yourself.
> - **SMTP failures are swallowed.** `MailKitEmailSender` catches every exception and only logs it, so `SendAsync` completes normally even when delivery fails. Missing `MimeKitOptions` produces the same logged error. SendGrid does not catch, and it also ignores the HTTP status of the response.
> - **The email body is logged** at information level, together with sender and receiver. Do not send secrets or personal data in bodies, or filter these logs.
> - **`Enable` and `DisplayName` have no effect.** To disable email in an environment, register a no-op `IEmailSender` before `AddEmailService`.
> - **SMTP sets the `Sender` header** from the explicit or default address, not a `From` header, and uses STARTTLS only.
> - The senders are singletons, and the SendGrid client is created per send.

## Usage scenarios

### 1. SMTP provider (default)

```csharp
builder.Services.AddEmailService(builder.Configuration);
```

```bash
EmailOptions__From=noreply@example.com
EmailOptions__MimeKitOptions__Host=smtp.example.com
EmailOptions__MimeKitOptions__Port=587
EmailOptions__MimeKitOptions__UserName=smtp-user
EmailOptions__MimeKitOptions__Password=<secret>
```

Why this configuration: works with any STARTTLS SMTP server.

### 2. SendGrid provider

```csharp
builder.Services.AddEmailService(builder.Configuration, EmailProvider.SendGrid);
```

```bash
EmailOptions__From=noreply@example.com
EmailOptions__SendGridOptions__ApiKey=<secret>
```

Why this configuration: HTTP API, no SMTP port needed.

### 3. Local development with a mail catcher

```bash
EmailOptions__From=dev@example.com
EmailOptions__MimeKitOptions__Host=localhost
EmailOptions__MimeKitOptions__Port=1025
EmailOptions__MimeKitOptions__UserName=any
EmailOptions__MimeKitOptions__Password=any
```

Why this configuration: a catcher such as Mailpit or MailHog shows messages locally. Check that the catcher supports the STARTTLS negotiation required by the client.

### 4. No-op sender in tests or disabled environments

```csharp
builder.Services.AddSingleton<IEmailSender, NullEmailSender>(); // before AddEmailService
builder.Services.AddEmailService(builder.Configuration);
```

```csharp
public sealed class NullEmailSender : IEmailSender
{
    public Task SendAsync(EmailObject emailObject) => Task.CompletedTask;
}
```

Why this configuration: `TryAddSingleton` keeps the first registration.

### 5. Send after a domain event

Handle the event, build an `EmailObject`, and call `SendAsync` in an event handler, as shown in the Sending section. Why this configuration: email stays out of the command transaction. Use the outbox pattern when delivery must not be lost, see [Core messaging](/guide/modules/core/messaging).

### 6. Wrap sending with retries

```csharp
public sealed class RetryingEmailSender(IEmailSender inner) : IEmailSender
{
    public Task SendAsync(EmailObject email) => Policies.Retry.ExecuteAsync(() => inner.SendAsync(email));
}
```

Why this configuration: transient failures are retried. Because the SMTP sender swallows exceptions, retries only help for SendGrid or a custom inner sender. See [Resiliency](/guide/modules/resiliency).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| No email, no exception | SMTP exception swallowed. Check the logs for the error. |
| `MimeKitOptions is empty.` in logs | Configuration section missing or misnamed. |
| Code overrides ignored | `configureOptions` is registered as a named option, see warnings. |
| Authentication fails | Wrong user or password, or the server does not offer STARTTLS on that port. |
| SendGrid mail not delivered | Invalid key or unverified sender. The response status is not checked, so inspect SendGrid activity. |

## Next steps

- [Resiliency](/guide/modules/resiliency) for retry and timeout policies.
- [Core events](/guide/modules/core/events) for event handlers that trigger email.
