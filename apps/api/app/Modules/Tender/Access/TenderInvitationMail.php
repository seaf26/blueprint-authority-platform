<?php

namespace App\Modules\Tender\Access;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * Spec 360 part 2 (owner decision 2026-12-18: email with password). Sent after the invitation commits. The password
 * travels only in this message and must be changed at first sign-in. A contractor already on the platform gets the
 * same message without sign-in details.
 */
final class TenderInvitationMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public function __construct(
        public readonly string $ownerCompany,
        public readonly string $projectLabel,
        public readonly string $tenderNumber,
        public readonly string $companyLabel,
        public readonly string $email,
        public readonly ?string $password,
        public readonly ?string $message,
        public readonly string $signInUrl,
        public readonly ?string $prequalificationClosesAt,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: "Private tender invitation / دعوة لمناقصة خاصة — {$this->tenderNumber}");
    }

    public function content(): Content
    {
        $owner = e($this->ownerCompany);
        $project = e($this->projectLabel);
        $number = e($this->tenderNumber);
        $company = e($this->companyLabel);
        $email = e($this->email);
        $url = e($this->signInUrl);
        $closes = $this->prequalificationClosesAt === null ? '' : e($this->prequalificationClosesAt);
        $note = $this->message === null || trim($this->message) === '' ? '' : nl2br(e(trim($this->message)));
        $password = $this->password === null ? null : e($this->password);

        $noteEn = $note === '' ? '' : "<p style=\"border-left:3px solid #f97316;padding-left:10px\">{$note}</p>";
        $noteAr = $note === '' ? '' : "<p style=\"border-right:3px solid #f97316;padding-right:10px\">{$note}</p>";
        $closesEn = $closes === '' ? '' : "<p>Prequalification closes on {$closes} (UTC).</p>";
        $closesAr = $closes === '' ? '' : "<p>يغلق التأهيل المسبق في {$closes} (بالتوقيت العالمي).</p>";
        $loginEn = $password === null
            ? "<p>Sign in with your usual account: <a href=\"{$url}\">{$url}</a>. You will find it under Tenders → Browse tenders.</p>"
            : "<p>We created an account for {$company} so you can apply:</p><p>Sign-in page: <a href=\"{$url}\">{$url}</a><br>Email: <b>{$email}</b><br>Temporary password: <b style=\"font-family:monospace\">{$password}</b></p><p>You will be asked to choose a new password the first time you sign in. Then open Tenders → Browse tenders.</p>";
        $loginAr = $password === null
            ? "<p>ادخل بحسابك المعتاد: <a href=\"{$url}\">{$url}</a>، وستجد المناقصة في المناقصات ← تصفّح المناقصات.</p>"
            : "<p>أنشأنا حسابًا لشركة {$company} لتتمكن من التقدّم:</p><p>صفحة الدخول: <a href=\"{$url}\">{$url}</a><br>البريد: <b>{$email}</b><br>كلمة المرور المؤقتة: <b style=\"font-family:monospace\" dir=\"ltr\">{$password}</b></p><p>سيُطلب منك اختيار كلمة مرور جديدة عند أول دخول. ثم افتح المناقصات ← تصفّح المناقصات.</p>";

        return new Content(htmlString: <<<HTML
            <div style="font-family:Arial,sans-serif;max-width:600px">
              <p>Hello,</p>
              <p><b>{$owner}</b> invites <b>{$company}</b> to a private tender on Blueprint Authority: <b>{$number}</b> — {$project}. Only invited companies can see it.</p>
              {$noteEn}
              {$loginEn}
              {$closesEn}
            </div>
            <div dir="rtl" style="font-family:Arial,sans-serif;max-width:600px;margin-top:24px">
              <p>مرحبًا،</p>
              <p>تدعو <b>{$owner}</b> شركة <b>{$company}</b> إلى مناقصة خاصة على Blueprint Authority: <b>{$number}</b> — {$project}. لا يراها إلا الشركات المدعوة.</p>
              {$noteAr}
              {$loginAr}
              {$closesAr}
            </div>
            HTML);
    }
}
