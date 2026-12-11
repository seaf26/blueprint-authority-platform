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
 * Spec 352 (11 Dec 2026): early warnings come first, one short sentence each in English and Arabic.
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
     * @param  list<array{code:string,en:string,ar:string,source?:string}>  $warnings
     */
    public function __construct(
        public readonly string $projectLabel,
        public readonly string $localDate,
        public readonly array $newItems,
        public readonly array $waiting,
        public readonly string $projectUrl,
        public readonly array $warnings = [],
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
        [$warnEn, $warnAr] = $this->warningLists();

        return new Content(htmlString: <<<HTML
            <div>
              <p><strong>{$project}</strong> — daily summary for {$date}</p>
              {$warnEn}
              {$waitEn}
              {$newEn}
              <p><a href="{$url}">Open the project</a></p>
              <p style="color:#666;font-size:12px">You asked for this daily summary. Turn it off in Account settings.</p>
            </div>
            <div dir="rtl" style="margin-top:24px">
              <p><strong>{$project}</strong> — الملخص اليومي ليوم {$dateAr}</p>
              {$warnAr}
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
    private function warningLists(): array
    {
        if ($this->warnings === []) {
            return ['', ''];
        }
        $en = '';
        $ar = '';
        foreach ($this->warnings as $warning) {
            $en .= '<li>'.e($warning['en']).'</li>';
            $ar .= '<li>'.$this->keepLatinInOrder(e($warning['ar'])).'</li>';
        }
        $byAssistant = in_array('assistant', array_column($this->warnings, 'source'), true);
        $noteEn = $byAssistant ? '<p style="color:#666;font-size:12px">Worded by AI from the project records and can be wrong. Open the project to check.</p>' : '';
        $noteAr = $byAssistant ? '<p style="color:#666;font-size:12px">صاغها الذكاء الاصطناعي من سجلات المشروع وقد تحتوي على أخطاء. افتح المشروع للتأكد.</p>' : '';
        $box = 'border-left:3px solid #b45309;padding:4px 12px;margin:12px 0';
        $boxAr = 'border-right:3px solid #b45309;padding:4px 12px;margin:12px 0';

        return [
            '<div style="'.$box.'"><p><strong>Early warnings</strong></p><ul>'.$en.'</ul>'.$noteEn.'</div>',
            '<div style="'.$boxAr.'"><p><strong>تنبيهات مبكرة</strong></p><ul>'.$ar.'</ul>'.$noteAr.'</div>',
        ];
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

    /**
     * Place names and codes such as "Grid A–D / 1–4 (C-04)" stay in English inside an Arabic sentence; marking each
     * such run left-to-right stops e-mail programs from reordering its brackets and numbers. Works on escaped text.
     */
    private function keepLatinInOrder(string $escaped): string
    {
        return preg_replace('/[A-Za-z0-9][A-Za-z0-9 ,.\/\-–()]*[A-Za-z0-9)]/u', '<span dir="ltr">$0</span>', $escaped) ?? $escaped;
    }

    private function arabicDigits(int|string $value): string
    {
        return strtr((string) $value, ['0' => '٠', '1' => '١', '2' => '٢', '3' => '٣', '4' => '٤', '5' => '٥', '6' => '٦', '7' => '٧', '8' => '٨', '9' => '٩']);
    }
}
