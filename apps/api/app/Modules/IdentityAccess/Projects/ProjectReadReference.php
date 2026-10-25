<?php

namespace App\Modules\IdentityAccess\Projects;

final readonly class ProjectReadReference
{
    public function __construct(
        public string $id,
        public string $label,
        public int $recordVersion,
    ) {}
}
