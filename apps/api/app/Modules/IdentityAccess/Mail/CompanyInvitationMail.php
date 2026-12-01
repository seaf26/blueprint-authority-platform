<?php

namespace App\Modules\IdentityAccess\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/** Sent after the invitation transaction commits. The raw token only ever travels in this message. */
final class CompanyInvitationMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public function __construct(
        public readonly string $companyLabel,
        public readonly string $accountLabel,
        public readonly string $acceptUrl,
        public readonly string $expiresAt,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Blueprint Authority — you have been invited / دعوة للانضمام');
    }

    public function content(): Content
    {
        $company = e($this->companyLabel);
        $name = e($this->accountLabel);
        $url = e($this->acceptUrl);
        $expires = e($this->expiresAt);

        return new Content(htmlString: <<<HTML
            <div>
              <p>Hello {$name},</p>
              <p>{$company} has invited you to Blueprint Authority. Set your password to activate your account:</p>
              <p><a href="{$url}">{$url}</a></p>
              <p>This link expires on {$expires} (UTC) and can be used once.</p>
            </div>
            <div dir="rtl" style="margin-top:24px">
              <p>مرحبًا {$name}،</p>
              <p>دعتك {$company} للانضمام إلى Blueprint Authority. عيّن كلمة المرور لتفعيل حسابك:</p>
              <p><a href="{$url}">{$url}</a></p>
              <p>ينتهي هذا الرابط في {$expires} (بالتوقيت العالمي) ويُستخدم مرة واحدة.</p>
            </div>
            HTML);
    }
}
