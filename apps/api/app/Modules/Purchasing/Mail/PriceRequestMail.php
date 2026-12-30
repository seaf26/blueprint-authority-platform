<?php

namespace App\Modules\Purchasing\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Mime\Email;
use Throwable;

/**
 * One supplier's price request, on the contractor's letterhead, in English and Arabic (spec 364, part 4). It carries
 * only what the supplier needs to answer: never another supplier, a budget, a planned cost, the contract or the BOQ line.
 */
final class PriceRequestMail extends Mailable implements ShouldQueue
{
    use Queueable, SerializesModels;

    /** @param  list<array{material:string,detail:?string,unit:string,quantity:string}>  $lines */
    public function __construct(
        public readonly string $askId,
        public readonly string $companyId,
        public readonly string $supplierName,
        public readonly string $number,
        public readonly array $lines,
        public readonly string $neededBy,
        public readonly string $answerBy,
        public readonly string $deliverTo,
        public readonly ?string $note,
        public readonly string $answersTo,
        public readonly bool $reminder,
    ) {}

    public function envelope(): Envelope
    {
        $company = $this->letterhead();
        [$en, $ar] = $this->reminder ? ['Reminder: price request', 'تذكير: طلب سعر'] : ['Price request', 'طلب سعر'];
        $logo = $company['logo'];

        return new Envelope(
            from: new Address((string) config('mail.from.address'), $company['nameEn'].' via '.config('app.name')),
            replyTo: [new Address($this->answersTo, $company['nameEn'])],
            subject: "{$en} {$this->number} / {$ar} {$this->number} — {$company['nameEn']}",
            using: $logo === null ? [] : [static fn (Email $email): Email => $email->embed($logo['bytes'], 'company-logo', $logo['type'])],
        );
    }

    public function content(): Content
    {
        $company = $this->letterhead();
        $logo = $company['logo'] === null ? '' : '<img src="cid:company-logo" alt="" style="max-height:64px;max-width:200px"><br>';
        $contact = implode(' · ', array_map(static fn (string $line): string => e($line), $company['contact']));

        return new Content(htmlString: '<div style="font-family:Arial,sans-serif;max-width:640px;color:#111">'
            .'<div style="border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:20px">'.$logo
            .'<b style="font-size:18px">'.e($company['nameEn']).'</b>'.($company['nameAr'] === $company['nameEn'] ? '' : ' · <b style="font-size:18px" dir="rtl">'.e($company['nameAr']).'</b>')
            .($contact === '' ? '' : '<br><span style="font-size:13px;color:#555">'.$contact.'</span>').'</div>'
            .$this->part('en', $company['nameEn']).$this->part('ar', $company['nameAr']).'</div>');
    }

    /** The queue gave up on this email: the page then says so beside the supplier. */
    public function failed(Throwable $exception): void
    {
        DB::table('purchasing_price_asks')->where('id', $this->askId)->update(['email_failed_at' => now()]);
    }

    private function part(string $language, string $company): string
    {
        $arabic = $language === 'ar';
        $date = static fn (string $day): string => '<b>'.e(Carbon::parse($day)->locale($language)->translatedFormat('j F Y')).'</b>';
        $by = '<b>'.e($company).'</b>';
        $address = '<a href="mailto:'.e($this->answersTo).'" dir="ltr">'.e($this->answersTo).'</a>';
        $copy = $arabic ? [
            'title' => ($this->reminder ? 'تذكير: ' : '').'طلب سعر', 'hello' => 'السادة '.e($this->supplierName).'،',
            'ask' => $this->reminder ? "طلبت منكم شركة {$by} سعر المواد التالية ولم يصلها ردكم بعد." : "تطلب منكم شركة {$by} سعر المواد التالية.",
            'columns' => ['المادة', 'الكمية', 'الوحدة'], 'needed' => 'مطلوبة في الموقع يوم', 'deliver' => 'مكان التسليم', 'answer' => 'آخر يوم للرد',
            'include' => 'يُرجى ذكر سعر الوحدة لكل مادة قبل الضريبة، وتكلفة النقل، وتاريخ التسليم، ومدة سريان السعر، وشروط السداد.',
            'reply' => "للرد، أجيبوا على هذه الرسالة أو اكتبوا إلى {$address}.",
        ] : [
            'title' => ($this->reminder ? 'Reminder: ' : '').'Price request', 'hello' => 'Dear '.e($this->supplierName).',',
            'ask' => $this->reminder ? "{$by} asked you for a price for these materials and has not had your answer yet." : "{$by} asks you for a price for these materials.",
            'columns' => ['Material', 'Quantity', 'Unit'], 'needed' => 'Needed on site on', 'deliver' => 'Deliver to', 'answer' => 'Last day to answer',
            'include' => 'Please give the price of one unit of each material before tax, the delivery cost, the delivery date, how long the price holds, and your payment terms.',
            'reply' => "To answer, reply to this email or write to {$address}.",
        ];
        $cell = 'border:1px solid #ccc;padding:8px;text-align:'.($arabic ? 'right' : 'left');
        $rows = '';
        foreach ($this->lines as $line) {
            $rows .= "<tr><td style=\"{$cell}\">".e($line['material']).($line['detail'] === null ? '' : ' · '.e($line['detail']))."</td><td style=\"{$cell}\" dir=\"ltr\">"
                .e(self::quantity($line['quantity']))."</td><td style=\"{$cell}\">".e($line['unit']).'</td></tr>';
        }
        $head = implode('', array_map(static fn (string $name): string => "<th style=\"{$cell};background:#f4f4f4\">{$name}</th>", $copy['columns']));
        $note = $this->note === null ? '' : '<p style="border-'.($arabic ? 'right' : 'left').':3px solid #111;padding:0 10px">'.nl2br(e($this->note)).'</p>';

        return '<div lang="'.$language.'" dir="'.($arabic ? 'rtl' : 'ltr').'" style="margin-bottom:32px;text-align:'.($arabic ? 'right' : 'left').'">'
            ."<h2 style=\"font-size:18px\">{$copy['title']} <span dir=\"ltr\">".e($this->number)."</span></h2><p>{$copy['hello']}</p><p>{$copy['ask']}</p>"
            ."<table style=\"border-collapse:collapse;width:100%\"><tr>{$head}</tr>{$rows}</table>"
            ."<p>{$copy['needed']}: {$date($this->neededBy)}<br>{$copy['deliver']}: <b>".e($this->deliverTo)."</b><br>{$copy['answer']}: {$date($this->answerBy)}</p>"
            ."{$note}<p>{$copy['include']}</p><p>{$copy['reply']}</p></div>";
    }

    /** "20.000" reads as twenty thousand in some countries, so whole quantities lose their zeros. */
    private static function quantity(string $quantity): string
    {
        return str_contains($quantity, '.') ? rtrim(rtrim($quantity, '0'), '.') : $quantity;
    }

    /** @return array{nameEn:string,nameAr:string,contact:list<string>,logo:array{bytes:string,type:string}|null} */
    private function letterhead(): array
    {
        $profile = DB::table('company_profiles')->where('company_id', $this->companyId)->first();
        $label = (string) DB::table('companies')->where('id', $this->companyId)->value('label');
        $bytes = ($profile->logo_base64 ?? null) === null ? false : base64_decode((string) $profile->logo_base64, true);

        return [
            'nameEn' => (string) ($profile->name_en ?? $profile->name_ar ?? $label), 'nameAr' => (string) ($profile->name_ar ?? $profile->name_en ?? $label),
            'contact' => array_values(array_filter([$profile->address ?? null, $profile->phone ?? null, $profile->email ?? null, $profile->website ?? null])),
            'logo' => $bytes === false ? null : ['bytes' => $bytes, 'type' => (string) $profile->logo_media_type],
        ];
    }
}
