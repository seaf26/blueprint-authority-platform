<?php

namespace App\Modules\Contracts\Http;

use App\Modules\Contracts\DTOs\ContractPaymentRules;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

/** The payment rules as a person sends them (spec 363), the same in a contract draft and after signing. */
final class PaymentRulesInput
{
    public const FIELDS = ['advance_basis_points', 'recovery_basis_points', 'retention_limit_basis_points', 'completion_release_basis_points', 'vat', 'deductions'];

    /**
     * @param  array<string,mixed>  $body
     * @param  bool  $advanceLeftToRecover  an advance paid before these rules is still being recovered
     * @return array{rules:array<string,mixed>|null,errors:array<string,mixed>}
     */
    public static function check(array $body, bool $advanceLeftToRecover = false): array
    {
        $percentage = ['integer', 'min:0', 'max:10000'];
        $positive = ['integer', 'min:1', 'max:10000'];
        $recovers = $advanceLeftToRecover || (int) (is_numeric($body['advance_basis_points'] ?? null) ? $body['advance_basis_points'] : 0) > 0;
        $validator = Validator::make($body, [
            'advance_basis_points' => ['required', ...$percentage],
            // Nothing is recovered when nothing was advanced, and an advance is always recovered.
            'recovery_basis_points' => ['required', ...($recovers ? $positive : ['integer', 'in:0'])],
            'retention_limit_basis_points' => ['present', 'nullable', ...$percentage],
            'completion_release_basis_points' => ['required', ...$percentage],
            'vat' => ['present', 'nullable', 'array:basis_points,after_recovery,after_retention'],
            'vat.basis_points' => ['required_with:vat', ...$positive],
            'vat.after_recovery' => ['required_with:vat', 'boolean:strict'],
            'vat.after_retention' => ['required_with:vat', 'boolean:strict'],
            'deductions' => ['present', 'list', 'max:10'],
            'deductions.*' => ['required', 'array:name_en,name_ar,basis_points,base'],
            'deductions.*.name_en' => ['required', 'string', 'max:120'],
            'deductions.*.name_ar' => ['required', 'string', 'max:120'],
            'deductions.*.basis_points' => ['required', ...$positive],
            'deductions.*.base' => ['required', Rule::in([ContractPaymentRules::BASE_WORK, ContractPaymentRules::BASE_NET])],
        ]);
        // An empty object is not an answer about VAT.
        if (array_diff(array_keys($body), self::FIELDS) !== [] || $validator->fails() || ($body['vat'] ?? null) === []) {
            return ['rules' => null, 'errors' => $validator->errors()->toArray()];
        }

        return ['errors' => [], 'rules' => [
            'advance_basis_points' => (int) $body['advance_basis_points'], 'recovery_basis_points' => (int) $body['recovery_basis_points'],
            'retention_limit_basis_points' => $body['retention_limit_basis_points'] === null ? null : (int) $body['retention_limit_basis_points'],
            'completion_release_basis_points' => (int) $body['completion_release_basis_points'],
            'vat' => $body['vat'] === null ? null : [
                'basis_points' => (int) $body['vat']['basis_points'], 'after_recovery' => $body['vat']['after_recovery'], 'after_retention' => $body['vat']['after_retention'],
            ],
            'deductions' => array_map(static fn (array $line): array => [
                'name_en' => trim($line['name_en']), 'name_ar' => trim($line['name_ar']), 'basis_points' => (int) $line['basis_points'], 'base' => $line['base'],
            ], $body['deductions']),
        ]];
    }
}
