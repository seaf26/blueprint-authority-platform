<?php

namespace App\Modules\Site\Events;

final class SiteCommittedEventEnvelope
{
    /**
     * @param  array<string,mixed>  $event
     * @return array<string,mixed>
     */
    public static function from(array $event): array
    {
        $event['eventType'] = 'workflow.transition.committed';
        $event['schemaVersion'] = 2;
        $event['producer'] = ['name' => 'site-contract', 'version' => '1.0.0'];
        $event['payload'] = ['kind' => 'workflow-transition'] + $event['payload'];

        return $event;
    }
}
