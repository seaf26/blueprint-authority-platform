<?php

namespace App\Modules\Purchasing\Mail;

use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Mime\Email;

/** What every email to a supplier shares (specs 364 and 382): the contractor's letterhead, its sender and its figures. */
trait SupplierLetter
{
    private function letterEnvelope(string $subject, string $answersTo): Envelope
    {
        $company = $this->letterhead();
        $logo = $company['logo'];

        return new Envelope(
            from: new Address((string) config('mail.from.address'), $company['nameEn'].' via '.config('app.name')),
            replyTo: [new Address($answersTo, $company['nameEn'])],
            subject: "{$subject} — {$company['nameEn']}",
            using: $logo === null ? [] : [static fn (Email $email): Email => $email->embed($logo['bytes'], 'company-logo', $logo['type'])],
        );
    }

    private function letterContent(string $body): Content
    {
        $company = $this->letterhead();
        $logo = $company['logo'] === null ? '' : '<img src="cid:company-logo" alt="" style="max-height:64px;max-width:200px"><br>';
        $contact = implode(' · ', array_map(static fn (string $line): string => e($line), $company['contact']));

        return new Content(htmlString: '<div style="font-family:Arial,sans-serif;max-width:640px;color:#111">'
            .'<div style="border-bottom:2px solid #111;padding-bottom:12px;margin-bottom:20px">'.$logo
            .'<b style="font-size:18px">'.e($company['nameEn']).'</b>'.($company['nameAr'] === $company['nameEn'] ? '' : ' · <b style="font-size:18px" dir="rtl">'.e($company['nameAr']).'</b>')
            .($contact === '' ? '' : '<br><span style="font-size:13px;color:#555">'.$contact.'</span>').'</div>'.$body.'</div>');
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
