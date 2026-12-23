<?php

namespace App\Modules\Equipment\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * The 08:00 machine paper warning (spec 367). It follows the daily email rule: counts and titles only, with a link,
 * English and Arabic together. No machine names, people or files.
 */
final class EquipmentWarningMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    /** @var array<int,array{string,string}> days before the end => title */
    private const TITLES = [
        0 => ['Machine papers that end today or have ended', 'أوراق معدات تنتهي اليوم أو انتهت'],
        7 => ['Machine papers that end within 7 days', 'أوراق معدات تنتهي خلال ٧ أيام'],
        30 => ['Machine papers that end within 30 days', 'أوراق معدات تنتهي خلال ٣٠ يومًا'],
    ];

    /** @param array<int,int> $counts days before the end => number of papers */
    public function __construct(public readonly string $localDate, public readonly array $counts, public readonly string $url) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Blueprint Authority — machine papers / أوراق المعدات');
    }

    public function content(): Content
    {
        $en = '';
        $ar = '';
        foreach (self::TITLES as $step => [$titleEn, $titleAr]) {
            $count = $this->counts[$step] ?? 0;
            if ($count > 0) {
                $en .= "<li>{$titleEn}: <strong>{$count}</strong></li>";
                $ar .= "<li>{$titleAr}: <strong>{$this->arabicDigits((string) $count)}</strong></li>";
            }
        }
        $date = e($this->localDate);
        $dateAr = $this->arabicDigits($date);
        $url = e($this->url);

        return new Content(htmlString: <<<HTML
            <div>
              <p><strong>Equipment</strong> — {$date}</p>
              <ul>{$en}</ul>
              <p><a href="{$url}">Open Equipment</a></p>
              <p style="color:#666;font-size:12px">You asked for the daily email. Turn it off in Account settings.</p>
            </div>
            <div dir="rtl" style="margin-top:24px">
              <p><strong>المعدات</strong> — {$dateAr}</p>
              <ul>{$ar}</ul>
              <p><a href="{$url}">افتح المعدات</a></p>
              <p style="color:#666;font-size:12px">طلبت البريد اليومي. يمكنك إيقافه من إعدادات الحساب.</p>
            </div>
            HTML);
    }

    private function arabicDigits(string $value): string
    {
        return strtr($value, ['0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩']);
    }
}
