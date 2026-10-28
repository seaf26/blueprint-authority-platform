<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Repositories\Contracts\SharedAuditEventRepository;
use Carbon\CarbonImmutable;
use Illuminate\Database\DatabaseManager;
use Illuminate\Support\Facades\Validator;
use InvalidArgumentException;
use LogicException;

final readonly class AppendSharedAuditEvent
{
    public function __construct(
        private DatabaseManager $database,
        private SharedAuditEventRepository $events,
    ) {}

    /** @param array<string,mixed> $event */
    public function append(array $event): void
    {
        if ($this->database->connection()->transactionLevel() < 1) {
            throw new LogicException('A shared audit event must join its domain transaction.');
        }

        if (! $this->hasExactKeys($event, ['eventId', 'eventType', 'schemaVersion', 'occurredAt', 'recordedAt', 'actor', 'scope', 'record', 'decision'])) {
            throw new InvalidArgumentException('The shared audit event does not match audit-event/v1.');
        }

        if (! is_int($event['schemaVersion']) || $event['schemaVersion'] !== 1
            || ! $this->isRfc3339DateTime($event['occurredAt'])
            || ! $this->isRfc3339DateTime($event['recordedAt'])) {
            throw new InvalidArgumentException('The shared audit event does not match audit-event/v1.');
        }

        $recordedAt = CarbonImmutable::now('UTC');
        $event['recordedAt'] = $recordedAt;

        $validator = Validator::make($event, [
            'eventId' => ['required', 'uuid'],
            'eventType' => ['required', 'in:identity.access-grant.issued,identity.access-grant.narrowed,identity.access-grant.revoked'],
            'schemaVersion' => ['required', 'integer', 'in:1'],
            'occurredAt' => ['required', 'string'],
            'recordedAt' => ['required', 'date'],
            'actor' => ['required', 'array:actorId,organisationId,roleReference,ipAddress'],
            'actor.actorId' => ['required', 'uuid'],
            'actor.organisationId' => ['required', 'uuid'],
            'actor.roleReference' => ['required', 'string', 'min:1', 'max:128'],
            'actor.ipAddress' => ['required', 'ip'],
            'scope' => ['required', 'array:kind,companyId,projectId,tenderId,contractId'],
            'scope.kind' => ['required', 'in:company,project,tender,contract'],
            'scope.companyId' => ['required', 'uuid'],
            'scope.projectId' => ['present', 'nullable', 'uuid'],
            'scope.tenderId' => ['present', 'nullable', 'uuid'],
            'scope.contractId' => ['present', 'nullable', 'uuid'],
            'record' => ['required', 'array:recordType,recordId,beforeVersion,afterVersion'],
            'record.recordType' => ['required', 'in:scoped-access-grant'],
            'record.recordId' => ['required', 'uuid'],
            'record.beforeVersion' => ['present', 'nullable', 'integer', 'min:1'],
            'record.afterVersion' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'in:issued,narrowed,revoked'],
        ]);

        if ($validator->fails()) {
            throw new InvalidArgumentException('The shared audit event does not match audit-event/v1.');
        }

        $kind = $event['scope']['kind'];
        $scopeMatches = match ($kind) {
            'company' => $event['scope']['projectId'] === null && $event['scope']['tenderId'] === null && $event['scope']['contractId'] === null,
            'project' => $this->isUuid($event['scope']['projectId']) && $event['scope']['tenderId'] === null && $event['scope']['contractId'] === null,
            'tender' => $this->isUuid($event['scope']['projectId']) && $this->isUuid($event['scope']['tenderId']) && $event['scope']['contractId'] === null,
            'contract' => $this->isUuid($event['scope']['projectId']) && $event['scope']['tenderId'] === null && $this->isUuid($event['scope']['contractId']),
            default => false,
        };
        $before = $event['record']['beforeVersion'];
        $after = $event['record']['afterVersion'];
        $change = str_replace('identity.access-grant.', '', $event['eventType']);
        $transitionMatches = $event['decision'] === $change
            && ($change === 'issued'
                ? $before === null && $after === 1
                : in_array($change, ['narrowed', 'revoked'], true) && is_int($before) && $after === $before + 1);

        if (! $scopeMatches || ! $transitionMatches || $recordedAt->lt(CarbonImmutable::parse($event['occurredAt']))) {
            throw new InvalidArgumentException('The shared audit event has an invalid scope or version transition.');
        }

        $event['occurredAt'] = CarbonImmutable::parse($event['occurredAt'])->utc();
        $this->events->append($event);
    }

    private function isUuid(mixed $value): bool
    {
        return is_string($value) && (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $value);
    }

    private function isRfc3339DateTime(mixed $value): bool
    {
        if (! is_string($value) || ! preg_match(
            '/^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.\d+)?(?:Z|([+-])(\d{2}):([0-5]\d))$/',
            $value,
            $parts,
        )) {
            return false;
        }

        if (! checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1])) {
            return false;
        }

        if (isset($parts[8]) && $parts[8] !== '' && (int) $parts[8] > 23) {
            return false;
        }

        return true;
    }

    /** @param array<string,mixed> $values
     * @param  list<string>  $expected
     */
    private function hasExactKeys(array $values, array $expected): bool
    {
        $keys = array_keys($values);
        sort($keys);
        sort($expected);

        return $keys === $expected;
    }
}
