"""J acceptance: selected existing real-PG regressions, no production writes."""
from test_detail_pages import (
    brand_api, catalog, cooperation, production, page,
    test_private_workspace_lifecycle_manifest_and_offline_exports as test_j_lifecycle_exports,
    test_strict_blocks_and_commands as test_j_strict_input,
    test_versions_source_and_reference_scopes as test_j_version_scope,
    test_export_revalidates_real_files_and_current_scope as test_j_export_damage,
    test_brand_four_roles_never_access_private_content as test_j_brand_privacy,
    test_snapshot_concurrent_idempotency as test_j_snapshot_concurrency,
)
