<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationLister;
use DomainException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ProjectNotifications implements ProjectNotificationLister
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectNotificationResolverRegistry $resolvers,
    ) {}

    public function record(
        string $eventId,
        string $projectId,
        string $recipientAccountId,
        string $sourceType,
        string $sourceId,
        int $businessVersion,
    ): void {
        if (! $this->recordIfCurrent($eventId, $projectId, $recipientAccountId, $sourceType, $sourceId, $businessVersion)) {
            throw new DomainException('The project notification source is unavailable.');
        }
    }

    public function recordIfCurrent(
        string $eventId,
        string $projectId,
        string $recipientAccountId,
        string $sourceType,
        string $sourceId,
        int $businessVersion,
        ?Carbon $occurredAt = null,
    ): bool {
        $resolver = $this->resolvers->forSource($sourceType);
        if ($resolver === null || ! Str::isUuid($eventId) || ! Str::isUuid($projectId)
            || ! Str::isUuid($recipientAccountId) || ! Str::isUuid($sourceId) || $businessVersion < 1
            || $this->resolveSource($resolver, $projectId, $sourceId, $businessVersion, $recipientAccountId, $eventId) === null) {
            return false;
        }

        $at = $occurredAt ?? now();
        DB::table('project_notifications')->insertOrIgnore([
            'id' => (string) Str::uuid(),
            'project_id' => $projectId,
            'recipient_customer_account_id' => $recipientAccountId,
            'source_type' => $sourceType,
            'source_record_id' => $sourceId,
            'source_business_version' => $businessVersion,
            'source_event_id' => $eventId,
            'dedupe_key' => hash('sha256', $eventId.'|'.$recipientAccountId),
            'read_at' => null,
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return true;
    }

    /** @return array{status:'ready'|'inaccessible',items:list<array{id:string,code:string,targetPath:string,readAt:mixed,occurredAt:mixed}>} */
    public function list(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || ! $this->canReadProjectOrAuthorizedInbox($user, $account, $projectId)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach (DB::table('project_notifications')->where('project_id', $projectId)
            ->where('recipient_customer_account_id', $account->id)
            ->orderByDesc('occurred_at')->orderByDesc('id')->cursor() as $row) {
            $resolver = $this->resolvers->forSource($row->source_type);
            $notice = $resolver === null ? null : $this->resolveSource(
                $resolver,
                $projectId,
                $row->source_record_id,
                (int) $row->source_business_version,
                $account->id,
                $row->source_event_id,
            );
            if ($notice === null) {
                continue;
            }
            $items[] = [
                'id' => $row->id,
                'code' => $notice['code'],
                'targetPath' => $notice['targetPath'],
                'readAt' => $row->read_at,
                'occurredAt' => $row->occurred_at,
            ];
            if (count($items) === 100) {
                break;
            }
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @return array{status:'ready',item:array{id:string,code:string,targetPath:string,readAt:mixed,occurredAt:mixed}}|array{status:'inaccessible'} */
    public function open(User $user, string $projectId, string $notificationId): array
    {
        if (! Str::isUuid($notificationId)) {
            return ['status' => 'inaccessible'];
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $projectId, $notificationId): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            $row = DB::table('project_notifications')->where('id', $notificationId)->where('project_id', $projectId)
                ->where('recipient_customer_account_id', $current->id)->first();
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            $resolver = $this->resolvers->forSource($row->source_type);
            $notice = $resolver === null ? null : $this->resolveSource(
                $resolver,
                $projectId,
                $row->source_record_id,
                (int) $row->source_business_version,
                $current->id,
                $row->source_event_id,
            );
            if ($notice === null) {
                return ['status' => 'inaccessible'];
            }

            return ['status' => 'ready', 'item' => [
                'id' => $row->id,
                'code' => $notice['code'],
                'targetPath' => $notice['targetPath'],
                'readAt' => $row->read_at,
                'occurredAt' => $row->occurred_at,
            ]];
        });
    }

    /** @return array{status:'ready'}|array{status:'inaccessible'} */
    public function markRead(User $user, string $projectId, string $notificationId): array
    {
        if (! Str::isUuid($notificationId)) {
            return ['status' => 'inaccessible'];
        }
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $projectId, $notificationId): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            $row = DB::table('project_notifications')
                ->where('id', $notificationId)
                ->where('project_id', $projectId)
                ->where('recipient_customer_account_id', $current->id)
                ->lockForUpdate()
                ->first();
            if ($row === null || $this->resolveCurrentNotice($row, $projectId, $current->id) === null) {
                return ['status' => 'inaccessible'];
            }
            if ($row->read_at === null) {
                $at = now();
                DB::table('project_notifications')->where('id', $row->id)->whereNull('read_at')->update([
                    'read_at' => $at,
                    'updated_at' => $at,
                ]);
            }

            return ['status' => 'ready'];
        });
    }

    /** @return array{status:'ready',changedCount:int}|array{status:'inaccessible'} */
    public function markAllRead(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $projectId): array {
            $current = $this->authority->customerAccountFor($user);
            if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->canReadProjectOrAuthorizedInbox($user, $current, $projectId)) {
                return ['status' => 'inaccessible'];
            }

            $changedCount = 0;
            $afterId = null;
            do {
                $query = DB::table('project_notifications')
                    ->where('project_id', $projectId)
                    ->where('recipient_customer_account_id', $current->id)
                    ->whereNull('read_at');
                if ($afterId !== null) {
                    $query->where('id', '>', $afterId);
                }
                $rows = $query->orderBy('id')->limit(100)->lockForUpdate()->get();
                if ($rows->isEmpty()) {
                    break;
                }
                $lastRow = $rows->last();
                $afterId = (string) $lastRow->id;

                foreach ($rows as $row) {
                    if ($this->resolveCurrentNotice($row, $projectId, $current->id) === null) {
                        continue;
                    }
                    $at = now();
                    $changedCount += DB::table('project_notifications')
                        ->where('id', $row->id)
                        ->whereNull('read_at')
                        ->update(['read_at' => $at, 'updated_at' => $at]);
                }
            } while ($rows->count() === 100);

            return ['status' => 'ready', 'changedCount' => $changedCount];
        });
    }

    /** @return array{code:string,targetPath:string}|null */
    private function resolveCurrentNotice(object $row, string $projectId, string $recipientAccountId): ?array
    {
        $resolver = $this->resolvers->forSource($row->source_type);
        if ($resolver === null) {
            return null;
        }

        return $this->resolveSource(
            $resolver,
            $projectId,
            $row->source_record_id,
            (int) $row->source_business_version,
            $recipientAccountId,
            $row->source_event_id,
        );
    }

    /** @return array{code:string,targetPath:string}|null */
    private function resolveSource(
        object $resolver,
        string $projectId,
        string $sourceId,
        int $businessVersion,
        string $recipientAccountId,
        string $sourceEventId,
    ): ?array {
        if ($resolver instanceof ProjectNotificationEventSourceResolver) {
            return $resolver->resolveForEvent($projectId, $sourceId, $businessVersion, $recipientAccountId, $sourceEventId);
        }

        return $resolver->resolve($projectId, $sourceId, $businessVersion, $recipientAccountId);
    }

    private function canReadProjectOrAuthorizedInbox(User $user, object $account, string $projectId): bool
    {
        $current = $this->authority->customerAccountFor($user);
        if ($current === null || $current->id !== $account->id || $current->company_id !== $account->company_id) {
            return false;
        }
        if ($this->authority->canReadProject($user, $projectId)) {
            return true;
        }
        if ($this->resolvers->canReadInbox($projectId, $account->id)) {
            return true;
        }

        foreach (DB::table('project_notifications')->where('project_id', $projectId)
            ->where('recipient_customer_account_id', $account->id)
            ->orderByDesc('occurred_at')->orderByDesc('id')->cursor() as $row) {
            $resolver = $this->resolvers->forSource($row->source_type);
            if ($resolver !== null && $this->resolveSource(
                $resolver,
                $projectId,
                $row->source_record_id,
                (int) $row->source_business_version,
                $account->id,
                $row->source_event_id,
            ) !== null) {
                return true;
            }
        }

        return false;
    }
}
