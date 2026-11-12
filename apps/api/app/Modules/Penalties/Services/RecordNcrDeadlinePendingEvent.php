<?php

namespace App\Modules\Penalties\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Creates one non-financial Pending event only from an explicit signed-rule/cap resolution. */
final readonly class RecordNcrDeadlinePendingEvent
{
    /**
     * @param  array<string,mixed>  $candidate  Immutable Site-owned deadline candidate facts.
     * @param  array<string,mixed>|null  $signedRule  Exact operative Contract rule resolution; null while unavailable.
     * @return array{status:string,event_id:?string}
     */
    public function execute(array $candidate, ?array $signedRule): array
    {
        if ($signedRule === null || ! $this->validSignedRule($signedRule)
            || ($candidate['response_was_timely'] ?? true) === true
            || ! is_string($candidate['ncr_ref']['recordId'] ?? null)
            || ! Str::isUuid($candidate['ncr_ref']['recordId'])
            || ! is_int($candidate['ncr_ref']['businessVersion'] ?? null)
            || ! is_string($candidate['deadline_ref']['recordId'] ?? null)
            || ! Str::isUuid($candidate['deadline_ref']['recordId'])
            || ! is_int($candidate['deadline_ref']['businessVersion'] ?? null)
            || ! is_string($candidate['project_id'] ?? null) || ! Str::isUuid($candidate['project_id'])
            || ! is_string($candidate['contract_id'] ?? null) || ! Str::isUuid($candidate['contract_id'])
            || $candidate['contract_id'] !== $signedRule['contract_record_id']
            || $candidate['project_id'] !== $signedRule['project_id']
            || ! is_int($candidate['contract_business_version'] ?? null)
            || $candidate['contract_business_version'] !== $signedRule['contract_business_version']
            || ! is_array($candidate['response_history'] ?? null)
            || ! $this->timestamp($candidate['original_deadline_at'] ?? null)
            || $this->hasTimelyResponse($candidate['response_history'] ?? null)
            || ! $this->timestamp($candidate['effective_deadline_at'] ?? null)
            || ! $this->timestamp($candidate['detected_at'] ?? null)
            || Carbon::parse($candidate['detected_at'])->lessThanOrEqualTo(Carbon::parse($candidate['effective_deadline_at']))) {
            return ['status' => 'unavailable', 'event_id' => null];
        }

        $identity = [
            'ncr_record_id' => $candidate['ncr_ref']['recordId'],
            'ncr_business_version' => $candidate['ncr_ref']['businessVersion'],
            'deadline_record_id' => $candidate['deadline_ref']['recordId'],
            'deadline_business_version' => $candidate['deadline_ref']['businessVersion'],
            'contract_record_id' => $signedRule['contract_record_id'],
            'contract_business_version' => $signedRule['contract_business_version'],
            'rule_record_id' => $signedRule['rule_record_id'],
            'rule_business_version' => $signedRule['rule_business_version'],
        ];
        $fingerprint = hash('sha256', json_encode([
            ...$identity,
            'project_id' => $candidate['project_id'],
            'contract_id' => $candidate['contract_id'],
            'original_deadline_at' => $candidate['original_deadline_at'],
            'effective_deadline_at' => $candidate['effective_deadline_at'],
            'detected_at' => $candidate['detected_at'],
            'response_history' => $candidate['response_history'] ?? [],
            'cap_value' => $signedRule['cap_value'],
            'cap_currency' => $signedRule['cap_currency'],
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));

        return DB::transaction(function () use ($identity, $candidate, $signedRule, $fingerprint): array {
            $existing = DB::table('penalty_ncr_deadline_pending_events')
                ->where($identity)
                ->lockForUpdate()
                ->first(['id', 'source_payload_sha256']);
            if ($existing !== null) {
                if (! hash_equals((string) $existing->source_payload_sha256, $fingerprint)) {
                    throw new RuntimeException('NCR Pending event key was replayed with changed immutable facts.');
                }

                return ['status' => 'pending', 'event_id' => (string) $existing->id];
            }

            $id = (string) Str::uuid();
            DB::table('penalty_ncr_deadline_pending_events')->insert([
                'id' => $id,
                ...$identity,
                'project_id' => $candidate['project_id'],
                'contract_id' => $candidate['contract_id'],
                'original_deadline_at' => Carbon::parse($candidate['original_deadline_at'])->utc(),
                'effective_deadline_at' => Carbon::parse($candidate['effective_deadline_at'])->utc(),
                'detected_at' => Carbon::parse($candidate['detected_at'])->utc(),
                'response_history_json' => json_encode($candidate['response_history'] ?? [], JSON_THROW_ON_ERROR),
                'cap_value' => $signedRule['cap_value'],
                'cap_currency' => $signedRule['cap_currency'],
                'status' => 'Pending',
                'source_payload_sha256' => $fingerprint,
                'created_at' => now(),
            ]);

            return ['status' => 'pending', 'event_id' => $id];
        });
    }

    /** @param array<string,mixed> $rule */
    private function validSignedRule(array $rule): bool
    {
        return ($rule['signature_verified'] ?? false) === true
            && is_string($rule['project_id'] ?? null) && Str::isUuid($rule['project_id'])
            && is_string($rule['contract_record_id'] ?? null) && Str::isUuid($rule['contract_record_id'])
            && is_int($rule['contract_business_version'] ?? null) && $rule['contract_business_version'] > 0
            && is_string($rule['rule_record_id'] ?? null) && Str::isUuid($rule['rule_record_id'])
            && is_int($rule['rule_business_version'] ?? null) && $rule['rule_business_version'] > 0
            && is_string($rule['cap_value'] ?? null)
            && preg_match('/^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/D', $rule['cap_value']) === 1
            && trim(str_replace('.', '', $rule['cap_value']), '0') !== ''
            && is_string($rule['cap_currency'] ?? null)
            && preg_match('/^[A-Z]{3}$/D', $rule['cap_currency']) === 1;
    }

    private function timestamp(mixed $value): bool
    {
        if (! is_string($value) || $value === '') {
            return false;
        }
        try {
            Carbon::parse($value);

            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    private function hasTimelyResponse(mixed $history): bool
    {
        if (! is_array($history)) {
            return false;
        }

        foreach ($history as $response) {
            if (! is_array($response) || ! is_bool($response['response_was_timely'] ?? null)
                || $response['response_was_timely'] === true) {
                return true;
            }
        }

        return false;
    }
}
