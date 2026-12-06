<?php

namespace App\Modules\ProjectNotifications\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/**
 * The daily digest. Owner decision 2026-12-06: counts and titles only, with a link; English and Arabic together.
 * It carries no comment text, drawing names, prices or bid details.
 */
final class DailyDigestMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    private const WAITING = [
        'ceo_decisions' => ['Drawings waiting for your decision', 'رسومات تنتظر قرارك'],
        'reviews_waiting' => ['Transmittals waiting for your review', 'إرسالات تنتظر مراجعتك'],
        'comments_to_answer' => ['Comments waiting for your reply', 'ملاحظات تنتظر ردك'],
        'comments_to_close' => ['Answered comments waiting for you to close', 'ملاحظات تم الرد عليها تنتظر إغلاقك'],
    ];

    /**
     * @param  list<array{code:string,count:int,en:string,ar:string}>  $newItems
     * @param  array{comments_to_answer:int,comments_to_close:int,reviews_waiting:int,ceo_decisions:int}  $waiting
     */
    public function __construct(
        public readonly string $projectLabel,
        public readonly string $localDate,
        public readonly array $newItems,
        public readonly array $waiting,
        public readonly string $projectUrl,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Blueprint Authority — daily summary / الملخص اليومي — '.$this->projectLabel);
    }

    public function content(): Content
    {
        $project = e($this->projectLabel);
        $date = e($this->localDate);
        $dateAr = e($this->arabicDigits($this->localDate));
        $url = e($this->projectUrl);
        [$newEn, $newAr] = $this->newLists();
        [$waitEn, $waitAr] = $this->waitingLists();

        return new Content(htmlString: <<<HTML
            <div>
              <p><strong>{$project}</strong> — daily summary for {$date}</p>
              {$waitEn}
              {$newEn}
              <p><a href="{$url}">Open the project</a></p>
              <p style="color:#666;font-size:12px">You asked for this daily summary. Turn it off in Account settings.</p>
            </div>
            <div dir="rtl" style="margin-top:24px">
              <p><strong>{$project}</strong> — الملخص اليومي ليوم {$dateAr}</p>
              {$waitAr}
              {$newAr}
              <p><a href="{$url}">افتح المشروع</a></p>
              <p style="color:#666;font-size:12px">طلبت هذا الملخص اليومي. يمكنك إيقافه من إعدادات الحساب.</p>
            </div>
            HTML);
    }

    /** @return array{string,string} */
    private function newLists(): array
    {
        if ($this->newItems === []) {
            return ['', ''];
        }
        $en = '';
        $ar = '';
        foreach ($this->newItems as $item) {
            $count = (int) $item['count'];
            $en .= '<li>'.e($item['en']).($count > 1 ? ' ×'.$count : '').'</li>';
            $ar .= '<li>'.e($item['ar']).($count > 1 ? ' ×'.$this->arabicDigits($count) : '').'</li>';
        }

        return ['<p>New for you:</p><ul>'.$en.'</ul>', '<p>جديد لك:</p><ul>'.$ar.'</ul>'];
    }

    /** @return array{string,string} */
    private function waitingLists(): array
    {
        $en = '';
        $ar = '';
        foreach (self::WAITING as $key => [$labelEn, $labelAr]) {
            $count = $this->waiting[$key];
            if ($count > 0) {
                $en .= '<li>'.e($labelEn).': '.$count.'</li>';
                $ar .= '<li>'.e($labelAr).': '.$this->arabicDigits($count).'</li>';
            }
        }

        return $en === '' ? ['', ''] : ['<p>Waiting on you:</p><ul>'.$en.'</ul>', '<p>بانتظارك:</p><ul>'.$ar.'</ul>'];
    }

    private function arabicDigits(int|string $value): string
    {
        return strtr((string) $value, ['0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩']);
    }
}
