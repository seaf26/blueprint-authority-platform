<?php

namespace Tests\Unit\IdentityAccess;

use App\Modules\IdentityAccess\Authorisation\ScopedGrantRoleCatalogue;
use PHPUnit\Framework\TestCase;

final class ScopedGrantRoleCatalogueTest extends TestCase
{
    public function test_consultant_project_director_is_a_consultant_project_role_requiring_design_appointment(): void
    {
        $catalogue = new ScopedGrantRoleCatalogue;

        self::assertTrue($catalogue->supports('consultant-project-director', 'project', ['Consultant']));
        self::assertFalse($catalogue->supports('consultant-project-director', 'tender', ['Consultant']));
        self::assertFalse($catalogue->supports('consultant-project-director', 'project', ['Owner']));
        self::assertTrue($catalogue->requiresDesignAppointment('consultant-project-director'));
    }
}
