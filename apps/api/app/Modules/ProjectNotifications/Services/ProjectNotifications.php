<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ProjectNotifications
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
        $resolver = $this->resolvers->forSource($sourceType);
        if ($resolver === null || ! Str::isUuid($eventId) || ! Str::isUuid($projectId)
            || ! Str::isUuid($recipientAccountId) || ! Str::isUuid($sourceId) || $businessVersion < 1
            || $resolver->resolve($projectId, $sourceId, $businessVersion, $recipientAccountId) === null) {
            throw new DomainException('The project notification source is unavailable.');
        }

        $at = now();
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
    }

    /** @return array{status:string,items:list<array{id:string,code:string,targetPath:string,readAt:mixed,occurredAt:mixed}>} */
    public function list(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach (DB::table('project_notifications')->where('project_id', $projectId)
            ->where('recipient_customer_account_id', $account->id)
            ->orderByDesc('occurred_at')->orderByDesc('id')->cursor() as $row) {
            $resolver = $this->resolvers->forSource($row->source_type);
            $notice = $resolver?->resolve($projectId, $row->source_record_id, (int) $row->source_business_version, $account->id);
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
            $notice = $resolver?->resolve($projectId, $row->source_record_id, (int) $row->source_business_version, $current->id);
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
}
