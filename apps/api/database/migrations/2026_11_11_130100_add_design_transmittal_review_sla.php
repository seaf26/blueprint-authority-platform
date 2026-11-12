<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('design_project_transmittal_review_slas')) {
            Schema::create('design_project_transmittal_review_slas', function (Blueprint $table): void {
                $table->foreignUuid('project_id')->primary()->constrained('projects')->cascadeOnDelete();
                $table->unsignedInteger('review_duration_seconds')->nullable();
                $table->unsignedInteger('settings_version');
                $table->foreignUuid('configured_by_customer_account_id')->nullable()
                    ->constrained('customer_accounts', 'id', 'dpt_sla_config_actor_fk')->restrictOnDelete();
                $table->uuid('last_command_id')->nullable();
                $table->char('last_command_fingerprint', 64)->nullable();
                $table->timestampTz('configured_at')->nullable();
                $table->timestamps();
                $table->unique('last_command_id', 'dpt_sla_last_command_uq');
            });
        } else {
            if (! $this->hasForeignKey('design_project_transmittal_review_slas', 'dpt_sla_config_actor_fk')) {
                Schema::table('design_project_transmittal_review_slas', function (Blueprint $table): void {
                    $table->foreign('configured_by_customer_account_id', 'dpt_sla_config_actor_fk')
                        ->references('id')->on('customer_accounts')->restrictOnDelete();
                });
            }
            if (! $this->hasUniqueIndex('design_project_transmittal_review_slas', ['last_command_id'])) {
                Schema::table('design_project_transmittal_review_slas', function (Blueprint $table): void {
                    $table->unique('last_command_id', 'dpt_sla_last_command_uq');
                });
            }
        }

        if (! Schema::hasTable('design_project_transmittal_review_sla_commands')) {
            Schema::create('design_project_transmittal_review_sla_commands', function (Blueprint $table): void {
                $table->uuid('command_id')->primary();
                $table->foreignUuid('project_id')->constrained('projects', 'id', 'dpt_sla_cmd_project_fk')->restrictOnDelete();
                $table->char('command_fingerprint', 64);
                $table->json('result');
                $table->timestampTz('created_at');
            });
        }

        Schema::table('design_transmittal_receipts', function (Blueprint $table): void {
            if (! Schema::hasColumn('design_transmittal_receipts', 'review_sla_duration_seconds')) {
                $table->unsignedInteger('review_sla_duration_seconds')->nullable();
            }
            if (! Schema::hasColumn('design_transmittal_receipts', 'review_due_at')) {
                $table->timestampTz('review_due_at')->nullable();
            }
        });
    }

    /** @return list<array{name: string, columns: list<string>, unique: bool}> */
    private function indexes(string $table): array
    {
        return Schema::getIndexes($table);
    }

    private function hasUniqueIndex(string $table, array $columns): bool
    {
        foreach ($this->indexes($table) as $index) {
            if (($index['unique'] ?? false) && ($index['columns'] ?? []) === $columns) {
                return true;
            }
        }

        return false;
    }

    private function hasForeignKey(string $table, string $name): bool
    {
        foreach (Schema::getForeignKeys($table) as $foreignKey) {
            if (($foreignKey['name'] ?? null) === $name) {
                return true;
            }
        }

        return false;
    }

    public function down(): void
    {
        Schema::dropIfExists('design_project_transmittal_review_sla_commands');
        Schema::table('design_transmittal_receipts', function (Blueprint $table): void {
            $table->dropColumn(['review_sla_duration_seconds', 'review_due_at']);
        });

        Schema::dropIfExists('design_project_transmittal_review_slas');
    }
};
