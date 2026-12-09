<?php

namespace App\Modules\IdentityAccess\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/** Spec 349: the sign-in code. It only ever travels in this message; the database holds a hash. */
final class TwoStepCodeMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    public function __construct(public readonly string $code, public readonly int $minutes) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Blueprint Authority — your sign-in code / رمز تسجيل الدخول');
    }

    public function content(): Content
    {
        $code = e($this->code);

        return new Content(htmlString: <<<HTML
            <div>
              <p>Your sign-in code is <strong style="font-size:20px;letter-spacing:3px">{$code}</strong>.</p>
              <p>It works once and expires in {$this->minutes} minutes. If you did not try to sign in, change your password.</p>
              <p dir="rtl">رمز تسجيل الدخول: <strong>{$code}</strong>. يعمل مرة واحدة وينتهي خلال {$this->minutes} دقائق. إذا لم تحاول تسجيل الدخول فغيّر كلمة المرور.</p>
            </div>
            HTML);
    }
}
