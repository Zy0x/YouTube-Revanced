@file:OptIn(kotlin.ExperimentalUnsignedTypes::class)
package app.reseam.patch.native

import app.reseam.patch.types.*

@Suppress("FunctionName")
private object Native {
    fun ensureInitialized() {}
    init {
        val androidLibrary = "reseam-sdk-native"
        val desktopPreferredLibrary = "boltffi_jni"
        val desktopFallbackLibrary = "boltffi"
        val vmName = System.getProperty("java.vm.name").orEmpty()
        val isAndroidRuntime =
            vmName.contains("dalvik", ignoreCase = true) ||
            vmName.contains("art", ignoreCase = true)
        if (isAndroidRuntime) {
            System.loadLibrary(androidLibrary)
        }
    }
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_components_component_names(): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_stream_open(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_stream_read(handle: Int, length: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_stream_close(handle: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_open(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, compression: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_append(handle: Int, `data`: java.nio.ByteBuffer, __boltffi_data_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_commit(handle: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_discard(handle: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_list(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_read(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_xml_with(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, attributes: java.nio.ByteBuffer, __boltffi_attributes_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_source_size(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int): Long
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_source_range(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, offset: Long, length: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_signers(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_inject(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, `data`: java.nio.ByteBuffer, __boltffi_data_len: Int, compression: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_delete(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_files_file_copy(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, bundle_relative: java.nio.ByteBuffer, __boltffi_bundle_relative_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, compression: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_package_name(component: java.nio.ByteBuffer, __boltffi_component_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_version_code(component: java.nio.ByteBuffer, __boltffi_component_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_version_name(component: java.nio.ByteBuffer, __boltffi_component_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_min_sdk_version(component: java.nio.ByteBuffer, __boltffi_component_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_split_name(component: java.nio.ByteBuffer, __boltffi_component_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_version_code(component: java.nio.ByteBuffer, __boltffi_component_len: Int, code: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_version_name(component: java.nio.ByteBuffer, __boltffi_component_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_min_sdk(component: java.nio.ByteBuffer, __boltffi_component_len: Int, sdk: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_add_permission(component: java.nio.ByteBuffer, __boltffi_component_len: Int, permission: java.nio.ByteBuffer, __boltffi_permission_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_attribute_int(component: java.nio.ByteBuffer, __boltffi_component_len: Int, element_name: java.nio.ByteBuffer, __boltffi_element_name_len: Int, attr_name: java.nio.ByteBuffer, __boltffi_attr_name_len: Int, value: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_attribute_string(component: java.nio.ByteBuffer, __boltffi_component_len: Int, element_name: java.nio.ByteBuffer, __boltffi_element_name_len: Int, attr_name: java.nio.ByteBuffer, __boltffi_attr_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_get_document(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_set_activity_config_changes(component: java.nio.ByteBuffer, __boltffi_component_len: Int, activity_name: java.nio.ByteBuffer, __boltffi_activity_name_len: Int, config_changes: java.nio.ByteBuffer, __boltffi_config_changes_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_add_intent_filter(component: java.nio.ByteBuffer, __boltffi_component_len: Int, activity_name: java.nio.ByteBuffer, __boltffi_activity_name_len: Int, action: java.nio.ByteBuffer, __boltffi_action_len: Int, category: java.nio.ByteBuffer, __boltffi_category_len: Int, mime_type: java.nio.ByteBuffer, __boltffi_mime_type_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_add_activity_alias(component: java.nio.ByteBuffer, __boltffi_component_len: Int, target_activity: java.nio.ByteBuffer, __boltffi_target_activity_len: Int, alias_name: java.nio.ByteBuffer, __boltffi_alias_name_len: Int, enabled: Boolean, label: java.nio.ByteBuffer, __boltffi_label_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_copy_intent_filters(component: java.nio.ByteBuffer, __boltffi_component_len: Int, from_activity: java.nio.ByteBuffer, __boltffi_from_activity_len: Int, to_activity: java.nio.ByteBuffer, __boltffi_to_activity_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_file_paths(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_files(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_file_path(component: java.nio.ByteBuffer, __boltffi_component_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_file_path_by_id(component: java.nio.ByteBuffer, __boltffi_component_len: Int, res_id: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_reference_by_id(component: java.nio.ByteBuffer, __boltffi_component_len: Int, res_id: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_add_file(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_files_res_add_file_data(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, `data`: java.nio.ByteBuffer, __boltffi_data_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_style_set(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, parent: java.nio.ByteBuffer, __boltffi_parent_len: Int, items: java.nio.ByteBuffer, __boltffi_items_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_style_set_in(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, parent: java.nio.ByteBuffer, __boltffi_parent_len: Int, items: java.nio.ByteBuffer, __boltffi_items_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_style_items(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_names(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_attr_add(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, formats: java.nio.ByteBuffer, __boltffi_formats_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_get(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_values_get(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_values_set(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, values: ByteArray): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_set(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, values: java.nio.ByteBuffer, __boltffi_values_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_string_array_set(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, values: java.nio.ByteBuffer, __boltffi_values_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_get(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, index: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_set(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, index: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_add(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_find_refs(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, string_index: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resource_values_res_replace_entry(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_id: Int, new_string_index: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_component_names(): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_component_for(res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_component_for_id(res_id: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_id(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_exists(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_exists_in(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_get_string(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_set_string(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_get_string_by_id(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_id: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_set_string_by_id(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_id: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_add_in(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_add_at(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int, qualifiers: java.nio.ByteBuffer, __boltffi_qualifiers_len: Int, id: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_add_id(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_add_raw(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, data_type: Byte, `data`: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_get_raw(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, res_type: java.nio.ByteBuffer, __boltffi_res_type_len: Int, res_name: java.nio.ByteBuffer, __boltffi_res_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_resources_res_set_package_name(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_get_attribute(doc: Int, element: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_set_attribute(doc: Int, element: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_set_attribute_ref(doc: Int, element: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, resource: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_remove_attribute(doc: Int, element: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_documents_xml_open(component_name: java.nio.ByteBuffer, __boltffi_component_name_len: Int, path: java.nio.ByteBuffer, __boltffi_path_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_documents_xml_close(handle: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_create_element(doc: Int, tag: java.nio.ByteBuffer, __boltffi_tag_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_append_child(doc: Int, parent: Int, child: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_insert_before(doc: Int, child: Int, before: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_remove_element(doc: Int, element: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_adopt(doc: Int, source: Int, element: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_clone_element(doc: Int, element: Int, depth: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_root(doc: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_find_by_tag(doc: Int, tag: java.nio.ByteBuffer, __boltffi_tag_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_find_by_attribute(doc: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_children(doc: Int, element: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_parent(doc: Int, element: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_tag_name(doc: Int, element: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_compile(text: java.nio.ByteBuffer, __boltffi_text_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_apk_xml_xml_declare_namespace(doc: Int, prefix: java.nio.ByteBuffer, __boltffi_prefix_len: Int, uri: java.nio.ByteBuffer, __boltffi_uri_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_annotations_add_class_annotation(c: Int, `annotation`: java.nio.ByteBuffer, __boltffi_annotation_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_annotations_add_method_annotation(m: Int, `annotation`: java.nio.ByteBuffer, __boltffi_annotation_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_annotations_add_field_annotation(c: Int, field_name: java.nio.ByteBuffer, __boltffi_field_name_len: Int, `annotation`: java.nio.ByteBuffer, __boltffi_annotation_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_app_order_method_app_position(m: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_app_order_class_app_position(c: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_set_class_access_flags(c: Int, flags: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_set_superclass(c: Int, superclass: java.nio.ByteBuffer, __boltffi_superclass_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_add_interface(c: Int, interface_descriptor: java.nio.ByteBuffer, __boltffi_interface_descriptor_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_remove_class(c: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_definal_class(c: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_superclass_chain(c: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_is_assignable(`actual`: java.nio.ByteBuffer, __boltffi_actual_len: Int, expected: java.nio.ByteBuffer, __boltffi_expected_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_class_ops_is_subclass(class_: java.nio.ByteBuffer, __boltffi_class__len: Int, ancestor: java.nio.ByteBuffer, __boltffi_ancestor_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_code_emit_code(m: Int, placement: java.nio.ByteBuffer, __boltffi_placement_len: Int, steps: java.nio.ByteBuffer, __boltffi_steps_len: Int, protected_: ShortArray, added: IntArray): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_fields_add_field(c: Int, `field`: java.nio.ByteBuffer, __boltffi_field_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_fields_remove_field(c: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_fields_set_field_access_flags(c: Int, field_name: java.nio.ByteBuffer, __boltffi_field_name_len: Int, flags: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_fields_set_static_field_value(c: Int, field_name: java.nio.ByteBuffer, __boltffi_field_name_len: Int, value: java.nio.ByteBuffer, __boltffi_value_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_app_entry_hook(): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_name(name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_strings(strings: java.nio.ByteBuffer, __boltffi_strings_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_proto(return_type: java.nio.ByteBuffer, __boltffi_return_type_len: Int, parameter_types: java.nio.ByteBuffer, __boltffi_parameter_types_len: Int, parameter: java.nio.ByteBuffer, __boltffi_parameter_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_opcodes(pattern: IntArray): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_class(descriptor: java.nio.ByteBuffer, __boltffi_descriptor_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_all_classes(): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_method_info(m: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_class_info(c: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_method_infos(methods: IntArray): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_class_infos(classes: IntArray): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_direct_methods(c: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_virtual_methods(c: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_methods_by_name(c: Int, name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_fields(c: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_classes_extending(superclass: java.nio.ByteBuffer, __boltffi_superclass_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_classes_implementing(`interface`: java.nio.ByteBuffer, __boltffi_interface_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_classes_with_instance_field(field_type: java.nio.ByteBuffer, __boltffi_field_type_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_methods_add_method(c: Int, method: java.nio.ByteBuffer, __boltffi_method_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_methods_remove_method(m: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_methods_set_method_access_flags(m: Int, flags: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_methods_clone_method(m: Int, new_name: java.nio.ByteBuffer, __boltffi_new_name_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_mutation_replace_body(m: Int, registers_size: Short, outs_size: Short, insns: java.nio.ByteBuffer, __boltffi_insns_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_mutation_insert_instructions(m: Int, index: Int, insns: java.nio.ByteBuffer, __boltffi_insns_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_mutation_replace_instruction(m: Int, index: Int, insns: java.nio.ByteBuffer, __boltffi_insns_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_mutation_remove_instructions(m: Int, index: Int, count: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_pools_is_added_dex(d: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_pools_request_dex_folding(): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first(m: Int, start: Int, op: Short): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_reversed(m: Int, start: Int, op: Short): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_literal(m: Int, literal: Long): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_literal_reversed(m: Int, literal: Long): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_string(m: Int, s: java.nio.ByteBuffer, __boltffi_s_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_string_with_prefix(m: Int, prefix: java.nio.ByteBuffer, __boltffi_prefix_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_string_containing(m: Int, part: java.nio.ByteBuffer, __boltffi_part_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_find_all_indices(m: Int, op: Short): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_method_call(m: Int, defining_class: java.nio.ByteBuffer, __boltffi_defining_class_len: Int, method_name: java.nio.ByteBuffer, __boltffi_method_name_len: Int, start: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_field_access(m: Int, op: Int, field_type: java.nio.ByteBuffer, __boltffi_field_type_len: Int, defining_class: java.nio.ByteBuffer, __boltffi_defining_class_len: Int, start: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_opcode_sequence(m: Int, opcodes: IntArray, start: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_registers_ensure_outs_size(m: Int, min_outs_size: Short): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_registers_grow_local_registers(m: Int, additional_locals: Short, protected_: ShortArray): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_registers_find_free_register(m: Int, at_index: Int, exclude: ShortArray): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_registers_register_writers(m: Int, index: Int, register_: Short): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_registers_instruction_jumps(m: Int, index: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_registers_jump_sources(m: Int, index: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_replace_operands_replace_strings(m: Int, old: java.nio.ByteBuffer, __boltffi_old_len: Int, new_: java.nio.ByteBuffer, __boltffi_new__len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_replace_operands_replace_literals(m: Int, old: Long, new_: Long): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_replace_operands_replace_method_call(m: Int, index: Int, new_class: java.nio.ByteBuffer, __boltffi_new_class_len: Int, new_name: java.nio.ByteBuffer, __boltffi_new_name_len: Int, new_proto: java.nio.ByteBuffer, __boltffi_new_proto_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_get_instructions(m: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_method_references(m: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_methods_by_string_prefix(prefix: java.nio.ByteBuffer, __boltffi_prefix_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_methods_by_string_part(part: java.nio.ByteBuffer, __boltffi_part_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_count_following_check_cast(sites: ByteArray, type_descriptor: java.nio.ByteBuffer, __boltffi_type_descriptor_len: Int, look_ahead: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_literal(literal: Long): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_string(s: java.nio.ByteBuffer, __boltffi_s_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_string_contains(substring: java.nio.ByteBuffer, __boltffi_substring_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_string_prefix(prefix: java.nio.ByteBuffer, __boltffi_prefix_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_all_method_handles(): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_instruction_string_ref(m: Int, index: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_calls_matching(pattern: java.nio.ByteBuffer, __boltffi_pattern_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_calls_in(m: Int, pattern: java.nio.ByteBuffer, __boltffi_pattern_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_field_accesses_matching(pattern: java.nio.ByteBuffer, __boltffi_pattern_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_bytecode_search_find_field_accesses_in(m: Int, pattern: java.nio.ByteBuffer, __boltffi_pattern_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_changes_mutation_changes(since: Long): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_changes_mutation_revision(): Long
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_hermes_hermes_version(): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_hermes_hermes_find_function(name: java.nio.ByteBuffer, __boltffi_name_len: Int, strings: java.nio.ByteBuffer, __boltffi_strings_len: Int, parameters: java.nio.ByteBuffer, __boltffi_parameters_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_hermes_hermes_module_imports(name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_hermes_hermes_hook(handle: Int, kind: Int, code: java.nio.ByteBuffer, __boltffi_code_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_identity_running_bundle(): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_inspection_report_target(matches: java.nio.ByteBuffer, __boltffi_matches_len: Int, winner: java.nio.ByteBuffer, __boltffi_winner_len: Int, many: Boolean, considered: Int, reasons: java.nio.ByteBuffer, __boltffi_reasons_len: Int, near_misses: java.nio.ByteBuffer, __boltffi_near_misses_len: Int, failure: java.nio.ByteBuffer, __boltffi_failure_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_inspection_report_output(text: java.nio.ByteBuffer, __boltffi_text_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_inspection_recording_resolutions(): Boolean
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_inspection_report_resolution(target: java.nio.ByteBuffer, __boltffi_target_len: Int, matches: java.nio.ByteBuffer, __boltffi_matches_len: Int, winner: java.nio.ByteBuffer, __boltffi_winner_len: Int, many: Boolean, considered: Int, reasons: java.nio.ByteBuffer, __boltffi_reasons_len: Int, near_misses: java.nio.ByteBuffer, __boltffi_near_misses_len: Int, failure: java.nio.ByteBuffer, __boltffi_failure_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_log_host_log_info(msg: java.nio.ByteBuffer, __boltffi_msg_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_log_host_log_warn(msg: java.nio.ByteBuffer, __boltffi_msg_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_log_host_log_debug(msg: java.nio.ByteBuffer, __boltffi_msg_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_native_native_find_function(library: java.nio.ByteBuffer, __boltffi_library_len: Int, abi: java.nio.ByteBuffer, __boltffi_abi_len: Int, symbol: java.nio.ByteBuffer, __boltffi_symbol_len: Int, strings: java.nio.ByteBuffer, __boltffi_strings_len: Int, bytes: java.nio.ByteBuffer, __boltffi_bytes_len: Int, nth: java.nio.ByteBuffer, __boltffi_nth_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_native_native_find_branch(function: Int, bytes: java.nio.ByteBuffer, __boltffi_bytes_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_native_native_always_return(function: Int, value: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_native_native_replace_bytes(function: Int, offset: Long, bytes: java.nio.ByteBuffer, __boltffi_bytes_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_native_native_always_take(branch: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_native_native_never_take(branch: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_get_string(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_get_bool(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_get_int(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_get_float(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_get_string_list(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_get_path(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_list_path_contents(key: java.nio.ByteBuffer, __boltffi_key_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_options_option_read_path_file(key: java.nio.ByteBuffer, __boltffi_key_len: Int, relative_path: java.nio.ByteBuffer, __boltffi_relative_path_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_output_output_components(): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_output_output_path(component: java.nio.ByteBuffer, __boltffi_component_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_output_output_replace(component: java.nio.ByteBuffer, __boltffi_component_len: Int, replacement: java.nio.ByteBuffer, __boltffi_replacement_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_output_output_temp_file(name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_output_bundle_file_path(bundle_relative: java.nio.ByteBuffer, __boltffi_bundle_relative_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_run_state_check_call(): Unit
    @JvmStatic external fun boltffi_function_reseam_patcher_bridge_run_state_check_invocation(): Unit
}

internal class FfiException(message: String) : RuntimeException(message)
internal class BoltFfiErrorBufferException(val bytes: ByteArray) : RuntimeException("BoltFFI call failed")

internal fun componentNames(): List<String> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_components_component_names() ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
}

internal fun fileStreamOpen(componentName: String?, apkPath: String): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_stream_open(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readU32() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_apkPath_wire.close()
    }
}

/**
 * The next `length` bytes of stream `handle`, fewer only at its end.
 */
internal fun fileStreamRead(handle: UInt, length: UInt): ByteArray = bridgeCall {
    val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_stream_read(handle.toInt(), length.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readBytes()
}

internal fun fileStreamClose(handle: UInt) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_stream_close(handle.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun fileWriteOpen(componentName: String?, apkPath: String, compression: FileCompression): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_open(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), compression.value) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_apkPath_wire.close()
    }
}

internal fun fileWriteAppend(handle: UInt, `data`: ByteArray) = bridgeCall {
    val __boltffi_data_wire = WireWriterPool.acquire(4 + `data`.size)
    val __boltffi_data_writer = __boltffi_data_wire.writer
    __boltffi_data_writer.writeBytes(`data`)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_append(handle.toInt(), __boltffi_data_wire.directBuffer(), __boltffi_data_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_data_wire.close()
    }
}

/**
 * Adds or replaces the entry with everything appended to `handle`.
 */
internal fun fileWriteCommit(handle: UInt) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_commit(handle.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun fileWriteDiscard(handle: UInt) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_apk_file_streams_file_write_discard(handle.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun fileList(componentName: String?): List<String> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_files_file_list(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun fileRead(componentName: String?, apkPath: String): ByteArray? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_files_file_read(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readBytes() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_apkPath_wire.close()
    }
}

internal fun fileXmlWith(componentName: String?, attributes: List<String>): List<String> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_attributes_wire = WireWriterPool.acquire(4 + attributes.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_attributes_writer = __boltffi_attributes_wire.writer
    __boltffi_attributes_writer.writeSequence(attributes, attributes.size, { __boltffi_attributes_writer, __boltffi_value_0 -> __boltffi_attributes_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_files_file_xml_with(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_attributes_wire.directBuffer(), __boltffi_attributes_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_attributes_wire.close()
    }
}

internal fun fileSourceSize(componentName: String?): ULong = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_files_file_source_size(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toULong()
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun fileSourceRange(componentName: String?, offset: ULong, length: UInt): ByteArray = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_files_file_source_range(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), offset.toLong(), length.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readBytes()
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun fileSigners(componentName: String?): List<ByteArray> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_files_file_signers(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readBytes() })
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun fileInject(componentName: String?, apkPath: String, `data`: ByteArray, compression: FileCompression) = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    val __boltffi_data_wire = WireWriterPool.acquire(4 + `data`.size)
    val __boltffi_data_writer = __boltffi_data_wire.writer
    __boltffi_data_writer.writeBytes(`data`)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_files_file_inject(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), __boltffi_data_wire.directBuffer(), __boltffi_data_wire.size(), compression.value)
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_apkPath_wire.close()
        __boltffi_data_wire.close()
    }
}

internal fun fileDelete(componentName: String?, apkPath: String) = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_files_file_delete(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size())
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_apkPath_wire.close()
    }
}

internal fun fileCopy(componentName: String?, bundleRelative: String, apkPath: String, compression: FileCompression) = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_bundleRelative_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(bundleRelative))
    val __boltffi_bundleRelative_writer = __boltffi_bundleRelative_wire.writer
    __boltffi_bundleRelative_writer.writeString(bundleRelative)
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_files_file_copy(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_bundleRelative_wire.directBuffer(), __boltffi_bundleRelative_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), compression.value)
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_bundleRelative_wire.close()
        __boltffi_apkPath_wire.close()
    }
}

internal fun manifestPackageName(component: String?): String? = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_package_name(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestVersionCode(component: String?): Int? = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_version_code(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalI32()
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestVersionName(component: String?): String? = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_version_name(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestMinSdkVersion(component: String?): UInt? = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_min_sdk_version(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestSplitName(component: String?): String? = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_split_name(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestSetVersionCode(component: String?, code: Int) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_version_code(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), code)
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestSetVersionName(component: String?, name: String) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_version_name(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun manifestSetMinSdk(component: String?, sdk: UInt) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_min_sdk(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), sdk.toInt())
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun manifestAddPermission(component: String?, permission: String) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_permission_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(permission))
    val __boltffi_permission_writer = __boltffi_permission_wire.writer
    __boltffi_permission_writer.writeString(permission)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_add_permission(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_permission_wire.directBuffer(), __boltffi_permission_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_permission_wire.close()
    }
}

internal fun manifestSetAttributeInt(component: String?, elementName: String, attrName: String, value: Int) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_elementName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(elementName))
    val __boltffi_elementName_writer = __boltffi_elementName_wire.writer
    __boltffi_elementName_writer.writeString(elementName)
    val __boltffi_attrName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(attrName))
    val __boltffi_attrName_writer = __boltffi_attrName_wire.writer
    __boltffi_attrName_writer.writeString(attrName)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_attribute_int(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_elementName_wire.directBuffer(), __boltffi_elementName_wire.size(), __boltffi_attrName_wire.directBuffer(), __boltffi_attrName_wire.size(), value)
    } finally {
        __boltffi_component_wire.close()
        __boltffi_elementName_wire.close()
        __boltffi_attrName_wire.close()
    }
}

internal fun manifestSetAttributeString(component: String?, elementName: String, attrName: String, value: String) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_elementName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(elementName))
    val __boltffi_elementName_writer = __boltffi_elementName_wire.writer
    __boltffi_elementName_writer.writeString(elementName)
    val __boltffi_attrName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(attrName))
    val __boltffi_attrName_writer = __boltffi_attrName_wire.writer
    __boltffi_attrName_writer.writeString(attrName)
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_set_attribute_string(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_elementName_wire.directBuffer(), __boltffi_elementName_wire.size(), __boltffi_attrName_wire.directBuffer(), __boltffi_attrName_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_elementName_wire.close()
        __boltffi_attrName_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun manifestGetDocument(componentName: String?): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_manifest_manifest_get_document(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun manifestSetActivityConfigChanges(component: String?, activityName: String, configChanges: String) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_activityName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(activityName))
    val __boltffi_activityName_writer = __boltffi_activityName_wire.writer
    __boltffi_activityName_writer.writeString(activityName)
    val __boltffi_configChanges_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(configChanges))
    val __boltffi_configChanges_writer = __boltffi_configChanges_wire.writer
    __boltffi_configChanges_writer.writeString(configChanges)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_set_activity_config_changes(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_activityName_wire.directBuffer(), __boltffi_activityName_wire.size(), __boltffi_configChanges_wire.directBuffer(), __boltffi_configChanges_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_activityName_wire.close()
        __boltffi_configChanges_wire.close()
    }
}

internal fun manifestAddIntentFilter(component: String?, activityName: String, action: String?, category: String?, mimeType: String?) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_activityName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(activityName))
    val __boltffi_activityName_writer = __boltffi_activityName_wire.writer
    __boltffi_activityName_writer.writeString(activityName)
    val __boltffi_action_wire = WireWriterPool.acquire(1 + (action?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_action_writer = __boltffi_action_wire.writer
    __boltffi_action_writer.writeOptionalValue(action, { __boltffi_action_writer, __boltffi_value_0 -> __boltffi_action_writer.writeString(__boltffi_value_0) })
    val __boltffi_category_wire = WireWriterPool.acquire(1 + (category?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_category_writer = __boltffi_category_wire.writer
    __boltffi_category_writer.writeOptionalValue(category, { __boltffi_category_writer, __boltffi_value_0 -> __boltffi_category_writer.writeString(__boltffi_value_0) })
    val __boltffi_mimeType_wire = WireWriterPool.acquire(1 + (mimeType?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_mimeType_writer = __boltffi_mimeType_wire.writer
    __boltffi_mimeType_writer.writeOptionalValue(mimeType, { __boltffi_mimeType_writer, __boltffi_value_0 -> __boltffi_mimeType_writer.writeString(__boltffi_value_0) })
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_add_intent_filter(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_activityName_wire.directBuffer(), __boltffi_activityName_wire.size(), __boltffi_action_wire.directBuffer(), __boltffi_action_wire.size(), __boltffi_category_wire.directBuffer(), __boltffi_category_wire.size(), __boltffi_mimeType_wire.directBuffer(), __boltffi_mimeType_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_activityName_wire.close()
        __boltffi_action_wire.close()
        __boltffi_category_wire.close()
        __boltffi_mimeType_wire.close()
    }
}

internal fun manifestAddActivityAlias(component: String?, targetActivity: String, aliasName: String, enabled: Boolean, label: String?) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_targetActivity_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(targetActivity))
    val __boltffi_targetActivity_writer = __boltffi_targetActivity_wire.writer
    __boltffi_targetActivity_writer.writeString(targetActivity)
    val __boltffi_aliasName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(aliasName))
    val __boltffi_aliasName_writer = __boltffi_aliasName_wire.writer
    __boltffi_aliasName_writer.writeString(aliasName)
    val __boltffi_label_wire = WireWriterPool.acquire(1 + (label?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_label_writer = __boltffi_label_wire.writer
    __boltffi_label_writer.writeOptionalValue(label, { __boltffi_label_writer, __boltffi_value_0 -> __boltffi_label_writer.writeString(__boltffi_value_0) })
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_add_activity_alias(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_targetActivity_wire.directBuffer(), __boltffi_targetActivity_wire.size(), __boltffi_aliasName_wire.directBuffer(), __boltffi_aliasName_wire.size(), enabled, __boltffi_label_wire.directBuffer(), __boltffi_label_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_targetActivity_wire.close()
        __boltffi_aliasName_wire.close()
        __boltffi_label_wire.close()
    }
}

internal fun manifestCopyIntentFilters(component: String?, fromActivity: String, toActivity: String) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_fromActivity_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(fromActivity))
    val __boltffi_fromActivity_writer = __boltffi_fromActivity_wire.writer
    __boltffi_fromActivity_writer.writeString(fromActivity)
    val __boltffi_toActivity_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(toActivity))
    val __boltffi_toActivity_writer = __boltffi_toActivity_wire.writer
    __boltffi_toActivity_writer.writeString(toActivity)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_manifest_activities_manifest_copy_intent_filters(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_fromActivity_wire.directBuffer(), __boltffi_fromActivity_wire.size(), __boltffi_toActivity_wire.directBuffer(), __boltffi_toActivity_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_fromActivity_wire.close()
        __boltffi_toActivity_wire.close()
    }
}

internal fun resFilePaths(componentName: String?, resType: String, resName: String): List<String> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_file_paths(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resFiles(componentName: String?, resType: String, resName: String): List<ConfigFile> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_files(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> ConfigFile.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resFilePath(component: String?, resType: String, resName: String): String = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_file_path(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readString()
    } finally {
        __boltffi_component_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resFilePathById(component: String?, resId: UInt): String = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_file_path_by_id(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), resId.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readString()
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun resReferenceById(component: String?, resId: UInt): String? = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_reference_by_id(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), resId.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun resAddFile(componentName: String?, resType: String, name: String, apkPath: String, qualifiers: String): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_add_file(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_name_wire.close()
        __boltffi_apkPath_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resAddFileData(componentName: String?, resType: String, name: String, apkPath: String, `data`: ByteArray, qualifiers: String): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    val __boltffi_data_wire = WireWriterPool.acquire(4 + `data`.size)
    val __boltffi_data_writer = __boltffi_data_wire.writer
    __boltffi_data_writer.writeBytes(`data`)
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_files_res_add_file_data(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), __boltffi_data_wire.directBuffer(), __boltffi_data_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_name_wire.close()
        __boltffi_apkPath_wire.close()
        __boltffi_data_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resStyleSet(componentName: String?, name: String, parent: String?, items: List<StyleItem>): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_parent_wire = WireWriterPool.acquire(1 + (parent?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_parent_writer = __boltffi_parent_wire.writer
    __boltffi_parent_writer.writeOptionalValue(parent, { __boltffi_parent_writer, __boltffi_value_0 -> __boltffi_parent_writer.writeString(__boltffi_value_0) })
    val __boltffi_items_wire = WireWriterPool.acquire(4 + items.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_items_writer = __boltffi_items_wire.writer
    __boltffi_items_writer.writeSequence(items, items.size, { __boltffi_items_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_items_writer) })
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_style_set(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_parent_wire.directBuffer(), __boltffi_parent_wire.size(), __boltffi_items_wire.directBuffer(), __boltffi_items_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_parent_wire.close()
        __boltffi_items_wire.close()
    }
}

internal fun resStyleSetIn(componentName: String?, name: String, parent: String?, items: List<StyleItem>, qualifiers: String): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_parent_wire = WireWriterPool.acquire(1 + (parent?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_parent_writer = __boltffi_parent_wire.writer
    __boltffi_parent_writer.writeOptionalValue(parent, { __boltffi_parent_writer, __boltffi_value_0 -> __boltffi_parent_writer.writeString(__boltffi_value_0) })
    val __boltffi_items_wire = WireWriterPool.acquire(4 + items.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_items_writer = __boltffi_items_wire.writer
    __boltffi_items_writer.writeSequence(items, items.size, { __boltffi_items_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_items_writer) })
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_style_set_in(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_parent_wire.directBuffer(), __boltffi_parent_wire.size(), __boltffi_items_wire.directBuffer(), __boltffi_items_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_parent_wire.close()
        __boltffi_items_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resStyleItems(componentName: String?, name: String, qualifiers: String): List<StyleItem>? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_style_items(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readSequence({ __boltffi_reader -> StyleItem.fromReader(__boltffi_reader) }) })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resNames(componentName: String?, resType: String): List<String> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_names(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
    }
}

internal fun resAttrAdd(componentName: String?, name: String, formats: String): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_formats_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(formats))
    val __boltffi_formats_writer = __boltffi_formats_wire.writer
    __boltffi_formats_writer.writeString(formats)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_attr_add(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_formats_wire.directBuffer(), __boltffi_formats_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_formats_wire.close()
    }
}

internal fun resArrayGet(componentName: String?, name: String): List<String> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_get(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun resArrayValuesGet(componentName: String?, name: String): List<ResourceScalar> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_values_get(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> ResourceScalar.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun resArrayValuesSet(componentName: String?, name: String, values: List<ResourceScalar>): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_values_set(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), DirectVectorCodec.writeRecordList(values, 8, { item, buffer, offset -> item.writeTo(buffer, offset) })) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun resArraySet(componentName: String?, name: String, values: List<String>): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_values_wire = WireWriterPool.acquire(4 + values.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_values_writer = __boltffi_values_wire.writer
    __boltffi_values_writer.writeSequence(values, values.size, { __boltffi_values_writer, __boltffi_value_0 -> __boltffi_values_writer.writeString(__boltffi_value_0) })
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_array_set(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_values_wire.directBuffer(), __boltffi_values_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_values_wire.close()
    }
}

internal fun resStringArraySet(componentName: String?, name: String, values: List<String>): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_values_wire = WireWriterPool.acquire(4 + values.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_values_writer = __boltffi_values_wire.writer
    __boltffi_values_writer.writeSequence(values, values.size, { __boltffi_values_writer, __boltffi_value_0 -> __boltffi_values_writer.writeString(__boltffi_value_0) })
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_string_array_set(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_values_wire.directBuffer(), __boltffi_values_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_values_wire.close()
    }
}

internal fun resPoolGet(componentName: String?, index: UInt): String? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_get(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), index.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun resPoolSet(componentName: String?, index: UInt, value: String) = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_set(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), index.toInt(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun resPoolAdd(componentName: String?, value: String): UInt = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_add(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun resPoolFindRefs(componentName: String?, stringIndex: UInt): List<ResourceRef> = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_pool_find_refs(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), stringIndex.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> ResourceRef.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun resReplaceEntry(componentName: String?, resId: UInt, newStringIndex: UInt) = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_resource_values_res_replace_entry(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), resId.toInt(), newStringIndex.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun resComponentNames(): List<String> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_component_names() ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
}

internal fun resComponentFor(resType: String, resName: String): String? = bridgeCall {
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_component_for(__boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resComponentForId(resId: UInt): String? = bridgeCall {
    val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_component_for_id(resId.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
}

internal fun resId(componentName: String?, resType: String, resName: String): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_id(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readU32() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resExists(componentName: String?, resType: String, resName: String): Boolean = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_exists(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resExistsIn(componentName: String?, resType: String, resName: String, qualifiers: String): Boolean = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_exists_in(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resGetString(componentName: String?, name: String): String? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_get_string(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun resSetString(componentName: String?, name: String, value: String): Boolean = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_set_string(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun resGetStringById(componentName: String?, resId: UInt): String? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_get_string_by_id(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), resId.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_componentName_wire.close()
    }
}

internal fun resSetStringById(componentName: String?, resId: UInt, value: String): Boolean = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_set_string_by_id(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), resId.toInt(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_value_wire.close()
    }
}

/**
 * Adds resource `name` in the configuration `qualifiers` names, written as in a `res/` directory name.
 */
internal fun resAddIn(componentName: String?, resType: String, name: String, value: String, qualifiers: String): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_add_in(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readU32() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_name_wire.close()
        __boltffi_value_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resAddAt(componentName: String?, resType: String, name: String, value: String, qualifiers: String, id: UInt): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    val __boltffi_qualifiers_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(qualifiers))
    val __boltffi_qualifiers_writer = __boltffi_qualifiers_wire.writer
    __boltffi_qualifiers_writer.writeString(qualifiers)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_add_at(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size(), __boltffi_qualifiers_wire.directBuffer(), __boltffi_qualifiers_wire.size(), id.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readU32() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_name_wire.close()
        __boltffi_value_wire.close()
        __boltffi_qualifiers_wire.close()
    }
}

internal fun resAddId(componentName: String?, name: String): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_add_id(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readU32() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun resAddRaw(componentName: String?, resType: String, name: String, dataType: UByte, `data`: UInt): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_add_raw(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), dataType.toByte(), `data`.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readU32() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun resGetRaw(componentName: String?, resType: String, resName: String): Long? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_resType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resType))
    val __boltffi_resType_writer = __boltffi_resType_wire.writer
    __boltffi_resType_writer.writeString(resType)
    val __boltffi_resName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(resName))
    val __boltffi_resName_writer = __boltffi_resName_wire.writer
    __boltffi_resName_writer.writeString(resName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_get_raw(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_resType_wire.directBuffer(), __boltffi_resType_wire.size(), __boltffi_resName_wire.directBuffer(), __boltffi_resName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readI64() })
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_resType_wire.close()
        __boltffi_resName_wire.close()
    }
}

internal fun resSetPackageName(componentName: String?, name: String) = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_resources_res_set_package_name(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_name_wire.close()
    }
}

internal fun xmlGetAttribute(doc: UInt, element: UInt, name: String): String? = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_get_attribute(doc.toInt(), element.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun xmlSetAttribute(doc: UInt, element: UInt, name: String, value: String) = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_set_attribute(doc.toInt(), element.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_name_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun xmlSetAttributeRef(doc: UInt, element: UInt, name: String, resource: UInt) = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_set_attribute_ref(doc.toInt(), element.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), resource.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun xmlRemoveAttribute(doc: UInt, element: UInt, name: String) = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        Native.boltffi_function_reseam_patcher_bridge_apk_xml_attributes_xml_remove_attribute(doc.toInt(), element.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size())
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun xmlOpen(componentName: String?, path: String): UInt? = bridgeCall {
    val __boltffi_componentName_wire = WireWriterPool.acquire(1 + (componentName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_componentName_writer = __boltffi_componentName_wire.writer
    __boltffi_componentName_writer.writeOptionalValue(componentName, { __boltffi_componentName_writer, __boltffi_value_0 -> __boltffi_componentName_writer.writeString(__boltffi_value_0) })
    val __boltffi_path_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(path))
    val __boltffi_path_writer = __boltffi_path_wire.writer
    __boltffi_path_writer.writeString(path)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_documents_xml_open(__boltffi_componentName_wire.directBuffer(), __boltffi_componentName_wire.size(), __boltffi_path_wire.directBuffer(), __boltffi_path_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_componentName_wire.close()
        __boltffi_path_wire.close()
    }
}

internal fun xmlClose(handle: UInt) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_apk_xml_documents_xml_close(handle.toInt())
}

internal fun xmlCreateElement(doc: UInt, tag: String): UInt = bridgeCall {
    val __boltffi_tag_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(tag))
    val __boltffi_tag_writer = __boltffi_tag_wire.writer
    __boltffi_tag_writer.writeString(tag)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_create_element(doc.toInt(), __boltffi_tag_wire.directBuffer(), __boltffi_tag_wire.size()).toUInt()
    } finally {
        __boltffi_tag_wire.close()
    }
}

internal fun xmlAppendChild(doc: UInt, parent: UInt, child: UInt) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_append_child(doc.toInt(), parent.toInt(), child.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun xmlInsertBefore(doc: UInt, child: UInt, before: UInt): UInt = bridgeCall {
    return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_insert_before(doc.toInt(), child.toInt(), before.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
}

internal fun xmlRemoveElement(doc: UInt, element: UInt) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_remove_element(doc.toInt(), element.toInt())
}

internal fun xmlAdopt(doc: UInt, source: UInt, element: UInt): UInt = bridgeCall {
    return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_adopt(doc.toInt(), source.toInt(), element.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
}

internal fun xmlCloneElement(doc: UInt, element: UInt, depth: CloneDepth): UInt = bridgeCall {
    return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_apk_xml_tree_xml_clone_element(doc.toInt(), element.toInt(), depth.value).toUInt()
}

internal fun xmlRoot(doc: UInt): UInt = bridgeCall {
    return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_root(doc.toInt()).toUInt()
}

internal fun xmlFindByTag(doc: UInt, tag: String): UIntArray = bridgeCall {
    val __boltffi_tag_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(tag))
    val __boltffi_tag_writer = __boltffi_tag_wire.writer
    __boltffi_tag_writer.writeString(tag)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_find_by_tag(doc.toInt(), __boltffi_tag_wire.directBuffer(), __boltffi_tag_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_tag_wire.close()
    }
}

internal fun xmlFindByAttribute(doc: UInt, name: String, value: String): UIntArray = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    val __boltffi_value_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(value))
    val __boltffi_value_writer = __boltffi_value_wire.writer
    __boltffi_value_writer.writeString(value)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_find_by_attribute(doc.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_name_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun xmlChildren(doc: UInt, element: UInt): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_children(doc.toInt(), element.toInt()) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun xmlParent(doc: UInt, element: UInt): UInt? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_parent(doc.toInt(), element.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU32()
}

internal fun xmlTagName(doc: UInt, element: UInt): String = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_tag_name(doc.toInt(), element.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readString()
}

internal fun xmlCompile(text: String): UInt = bridgeCall {
    val __boltffi_text_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(text))
    val __boltffi_text_writer = __boltffi_text_wire.writer
    __boltffi_text_writer.writeString(text)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_compile(__boltffi_text_wire.directBuffer(), __boltffi_text_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_text_wire.close()
    }
}

internal fun xmlDeclareNamespace(doc: UInt, prefix: String, uri: String) = bridgeCall {
    val __boltffi_prefix_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(prefix))
    val __boltffi_prefix_writer = __boltffi_prefix_wire.writer
    __boltffi_prefix_writer.writeString(prefix)
    val __boltffi_uri_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(uri))
    val __boltffi_uri_writer = __boltffi_uri_wire.writer
    __boltffi_uri_writer.writeString(uri)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_apk_xml_xml_declare_namespace(doc.toInt(), __boltffi_prefix_wire.directBuffer(), __boltffi_prefix_wire.size(), __boltffi_uri_wire.directBuffer(), __boltffi_uri_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_prefix_wire.close()
        __boltffi_uri_wire.close()
    }
}

internal fun addClassAnnotation(c: UInt, `annotation`: AnnotationItem) = bridgeCall {
    val __boltffi_annotation_wire = WireWriterPool.acquire(`annotation`.wireSize())
    val __boltffi_annotation_writer = __boltffi_annotation_wire.writer
    `annotation`.writeTo(__boltffi_annotation_writer)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_annotations_add_class_annotation(c.toInt(), __boltffi_annotation_wire.directBuffer(), __boltffi_annotation_wire.size())
    } finally {
        __boltffi_annotation_wire.close()
    }
}

internal fun addMethodAnnotation(m: UInt, `annotation`: AnnotationItem) = bridgeCall {
    val __boltffi_annotation_wire = WireWriterPool.acquire(`annotation`.wireSize())
    val __boltffi_annotation_writer = __boltffi_annotation_wire.writer
    `annotation`.writeTo(__boltffi_annotation_writer)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_annotations_add_method_annotation(m.toInt(), __boltffi_annotation_wire.directBuffer(), __boltffi_annotation_wire.size())
    } finally {
        __boltffi_annotation_wire.close()
    }
}

internal fun addFieldAnnotation(c: UInt, fieldName: String, `annotation`: AnnotationItem) = bridgeCall {
    val __boltffi_fieldName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(fieldName))
    val __boltffi_fieldName_writer = __boltffi_fieldName_wire.writer
    __boltffi_fieldName_writer.writeString(fieldName)
    val __boltffi_annotation_wire = WireWriterPool.acquire(`annotation`.wireSize())
    val __boltffi_annotation_writer = __boltffi_annotation_wire.writer
    `annotation`.writeTo(__boltffi_annotation_writer)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_annotations_add_field_annotation(c.toInt(), __boltffi_fieldName_wire.directBuffer(), __boltffi_fieldName_wire.size(), __boltffi_annotation_wire.directBuffer(), __boltffi_annotation_wire.size())
    } finally {
        __boltffi_fieldName_wire.close()
        __boltffi_annotation_wire.close()
    }
}

internal fun methodAppPosition(m: UInt): AppPosition? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_app_order_method_app_position(m.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> AppPosition.fromReader(__boltffi_reader) })
}

internal fun classAppPosition(c: UInt): AppPosition? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_app_order_class_app_position(c.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> AppPosition.fromReader(__boltffi_reader) })
}

internal fun setClassAccessFlags(c: UInt, flags: UInt) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_set_class_access_flags(c.toInt(), flags.toInt())
}

internal fun setSuperclass(c: UInt, superclass: String) = bridgeCall {
    val __boltffi_superclass_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(superclass))
    val __boltffi_superclass_writer = __boltffi_superclass_wire.writer
    __boltffi_superclass_writer.writeString(superclass)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_set_superclass(c.toInt(), __boltffi_superclass_wire.directBuffer(), __boltffi_superclass_wire.size())
    } finally {
        __boltffi_superclass_wire.close()
    }
}

internal fun addInterface(c: UInt, interfaceDescriptor: String) = bridgeCall {
    val __boltffi_interfaceDescriptor_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(interfaceDescriptor))
    val __boltffi_interfaceDescriptor_writer = __boltffi_interfaceDescriptor_wire.writer
    __boltffi_interfaceDescriptor_writer.writeString(interfaceDescriptor)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_add_interface(c.toInt(), __boltffi_interfaceDescriptor_wire.directBuffer(), __boltffi_interfaceDescriptor_wire.size())
    } finally {
        __boltffi_interfaceDescriptor_wire.close()
    }
}

internal fun removeClass(c: UInt) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_remove_class(c.toInt())
}

internal fun definalClass(c: UInt) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_definal_class(c.toInt())
}

internal fun superclassChain(c: UInt): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_superclass_chain(c.toInt()) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun isAssignable(`actual`: String, expected: String): Boolean = bridgeCall {
    val __boltffi_actual_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(`actual`))
    val __boltffi_actual_writer = __boltffi_actual_wire.writer
    __boltffi_actual_writer.writeString(`actual`)
    val __boltffi_expected_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(expected))
    val __boltffi_expected_writer = __boltffi_expected_wire.writer
    __boltffi_expected_writer.writeString(expected)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_is_assignable(__boltffi_actual_wire.directBuffer(), __boltffi_actual_wire.size(), __boltffi_expected_wire.directBuffer(), __boltffi_expected_wire.size())
    } finally {
        __boltffi_actual_wire.close()
        __boltffi_expected_wire.close()
    }
}

internal fun isSubclass(`class`: String, ancestor: String): Boolean = bridgeCall {
    val __boltffi_class_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(`class`))
    val __boltffi_class_writer = __boltffi_class_wire.writer
    __boltffi_class_writer.writeString(`class`)
    val __boltffi_ancestor_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(ancestor))
    val __boltffi_ancestor_writer = __boltffi_ancestor_wire.writer
    __boltffi_ancestor_writer.writeString(ancestor)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_class_ops_is_subclass(__boltffi_class_wire.directBuffer(), __boltffi_class_wire.size(), __boltffi_ancestor_wire.directBuffer(), __boltffi_ancestor_wire.size())
    } finally {
        __boltffi_class_wire.close()
        __boltffi_ancestor_wire.close()
    }
}

/**
 * Places code written over temporaries into method `m` and returns the edits that made, in
 * order. `protected` names registers the code must leave alone although nothing reads them yet.
 * `added` lists, sorted, the instructions earlier patches added to the method.
 */
internal fun emitCode(m: UInt, placement: CodePlacement, steps: List<CodeStep>, `protected`: UShortArray, added: UIntArray): List<CodeEdit> = bridgeCall {
    val __boltffi_placement_wire = WireWriterPool.acquire(placement.wireSize())
    val __boltffi_placement_writer = __boltffi_placement_wire.writer
    placement.writeTo(__boltffi_placement_writer)
    val __boltffi_steps_wire = WireWriterPool.acquire(4 + steps.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_steps_writer = __boltffi_steps_wire.writer
    __boltffi_steps_writer.writeSequence(steps, steps.size, { __boltffi_steps_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_steps_writer) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_bytecode_code_emit_code(m.toInt(), __boltffi_placement_wire.directBuffer(), __boltffi_placement_wire.size(), __boltffi_steps_wire.directBuffer(), __boltffi_steps_wire.size(), `protected`.asShortArray(), added.asIntArray()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> CodeEdit.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_placement_wire.close()
        __boltffi_steps_wire.close()
    }
}

internal fun addField(c: UInt, `field`: NewField) = bridgeCall {
    val __boltffi_field_wire = WireWriterPool.acquire(`field`.wireSize())
    val __boltffi_field_writer = __boltffi_field_wire.writer
    `field`.writeTo(__boltffi_field_writer)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_fields_add_field(c.toInt(), __boltffi_field_wire.directBuffer(), __boltffi_field_wire.size())
    } finally {
        __boltffi_field_wire.close()
    }
}

internal fun removeField(c: UInt, name: String) = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_fields_remove_field(c.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size())
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun setFieldAccessFlags(c: UInt, fieldName: String, flags: UInt) = bridgeCall {
    val __boltffi_fieldName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(fieldName))
    val __boltffi_fieldName_writer = __boltffi_fieldName_wire.writer
    __boltffi_fieldName_writer.writeString(fieldName)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_fields_set_field_access_flags(c.toInt(), __boltffi_fieldName_wire.directBuffer(), __boltffi_fieldName_wire.size(), flags.toInt())
    } finally {
        __boltffi_fieldName_wire.close()
    }
}

internal fun setStaticFieldValue(c: UInt, fieldName: String, value: EncodedVal) = bridgeCall {
    val __boltffi_fieldName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(fieldName))
    val __boltffi_fieldName_writer = __boltffi_fieldName_wire.writer
    __boltffi_fieldName_writer.writeString(fieldName)
    val __boltffi_value_wire = WireWriterPool.acquire(value.wireSize())
    val __boltffi_value_writer = __boltffi_value_wire.writer
    value.writeTo(__boltffi_value_writer)
    try {
        Native.boltffi_function_reseam_patcher_bridge_bytecode_fields_set_static_field_value(c.toInt(), __boltffi_fieldName_wire.directBuffer(), __boltffi_fieldName_wire.size(), __boltffi_value_wire.directBuffer(), __boltffi_value_wire.size())
    } finally {
        __boltffi_fieldName_wire.close()
        __boltffi_value_wire.close()
    }
}

internal fun appEntryHook(): UInt = bridgeCall {
    return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_app_entry_hook() } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
}

internal fun findMethodsByName(name: String): UIntArray = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_name(__boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun findMethodsByStrings(strings: List<String>): UIntArray = bridgeCall {
    val __boltffi_strings_wire = WireWriterPool.acquire(4 + strings.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_strings_writer = __boltffi_strings_wire.writer
    __boltffi_strings_writer.writeSequence(strings, strings.size, { __boltffi_strings_writer, __boltffi_value_0 -> __boltffi_strings_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_strings(__boltffi_strings_wire.directBuffer(), __boltffi_strings_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_strings_wire.close()
    }
}

internal fun findMethodsByProto(returnType: String?, parameterTypes: List<String>?, parameter: String?): UIntArray = bridgeCall {
    val __boltffi_returnType_wire = WireWriterPool.acquire(1 + (returnType?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_returnType_writer = __boltffi_returnType_wire.writer
    __boltffi_returnType_writer.writeOptionalValue(returnType, { __boltffi_returnType_writer, __boltffi_value_0 -> __boltffi_returnType_writer.writeString(__boltffi_value_0) })
    val __boltffi_parameterTypes_wire = WireWriterPool.acquire(1 + (parameterTypes?.let { __boltffi_value_0 -> 4 + __boltffi_value_0.sumOf { __boltffi_value_1 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_1); __boltffi_size } } ?: 0))
    val __boltffi_parameterTypes_writer = __boltffi_parameterTypes_wire.writer
    __boltffi_parameterTypes_writer.writeOptionalValue(parameterTypes, { __boltffi_parameterTypes_writer, __boltffi_value_0 -> __boltffi_parameterTypes_writer.writeSequence(__boltffi_value_0, __boltffi_value_0.size, { __boltffi_parameterTypes_writer, __boltffi_value_1 -> __boltffi_parameterTypes_writer.writeString(__boltffi_value_1) }) })
    val __boltffi_parameter_wire = WireWriterPool.acquire(1 + (parameter?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_parameter_writer = __boltffi_parameter_wire.writer
    __boltffi_parameter_writer.writeOptionalValue(parameter, { __boltffi_parameter_writer, __boltffi_value_0 -> __boltffi_parameter_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_proto(__boltffi_returnType_wire.directBuffer(), __boltffi_returnType_wire.size(), __boltffi_parameterTypes_wire.directBuffer(), __boltffi_parameterTypes_wire.size(), __boltffi_parameter_wire.directBuffer(), __boltffi_parameter_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_returnType_wire.close()
        __boltffi_parameterTypes_wire.close()
        __boltffi_parameter_wire.close()
    }
}

internal fun findMethodsByOpcodes(pattern: IntArray): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_methods_by_opcodes(pattern) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun findClass(descriptor: String): UInt? = bridgeCall {
    val __boltffi_descriptor_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(descriptor))
    val __boltffi_descriptor_writer = __boltffi_descriptor_wire.writer
    __boltffi_descriptor_writer.writeString(descriptor)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_class(__boltffi_descriptor_wire.directBuffer(), __boltffi_descriptor_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_descriptor_wire.close()
    }
}

internal fun getAllClasses(): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_all_classes() ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun getMethodInfo(m: UInt): MethodInfo? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_method_info(m.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> MethodInfo.fromReader(__boltffi_reader) })
}

internal fun getClassInfo(c: UInt): ClassInfo? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_class_info(c.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> ClassInfo.fromReader(__boltffi_reader) })
}

internal fun getMethodInfos(methods: UIntArray): List<MethodInfo> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_method_infos(methods.asIntArray()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> MethodInfo.fromReader(__boltffi_reader) })
}

internal fun getClassInfos(classes: UIntArray): List<ClassInfo> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_get_class_infos(classes.asIntArray()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> ClassInfo.fromReader(__boltffi_reader) })
}

internal fun classDirectMethods(c: UInt): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_direct_methods(c.toInt()) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun classVirtualMethods(c: UInt): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_virtual_methods(c.toInt()) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun classMethodsByName(c: UInt, name: String): UIntArray = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_methods_by_name(c.toInt(), __boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun classFields(c: UInt): List<FieldInfo> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_class_fields(c.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> FieldInfo.fromReader(__boltffi_reader) })
}

internal fun findClassesExtending(superclass: String): UIntArray = bridgeCall {
    val __boltffi_superclass_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(superclass))
    val __boltffi_superclass_writer = __boltffi_superclass_wire.writer
    __boltffi_superclass_writer.writeString(superclass)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_classes_extending(__boltffi_superclass_wire.directBuffer(), __boltffi_superclass_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_superclass_wire.close()
    }
}

internal fun findClassesImplementing(`interface`: String): UIntArray = bridgeCall {
    val __boltffi_interface_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(`interface`))
    val __boltffi_interface_writer = __boltffi_interface_wire.writer
    __boltffi_interface_writer.writeString(`interface`)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_classes_implementing(__boltffi_interface_wire.directBuffer(), __boltffi_interface_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_interface_wire.close()
    }
}

internal fun findClassesWithInstanceField(fieldType: String): UIntArray = bridgeCall {
    val __boltffi_fieldType_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(fieldType))
    val __boltffi_fieldType_writer = __boltffi_fieldType_wire.writer
    __boltffi_fieldType_writer.writeString(fieldType)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_lookup_find_classes_with_instance_field(__boltffi_fieldType_wire.directBuffer(), __boltffi_fieldType_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_fieldType_wire.close()
    }
}

internal fun addMethod(c: UInt, method: NewMethod): UInt = bridgeCall {
    val __boltffi_method_wire = WireWriterPool.acquire(method.wireSize())
    val __boltffi_method_writer = __boltffi_method_wire.writer
    method.writeTo(__boltffi_method_writer)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_methods_add_method(c.toInt(), __boltffi_method_wire.directBuffer(), __boltffi_method_wire.size()).toUInt()
    } finally {
        __boltffi_method_wire.close()
    }
}

internal fun removeMethod(m: UInt) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_bytecode_methods_remove_method(m.toInt())
}

internal fun setMethodAccessFlags(m: UInt, flags: UInt): MethodEdit? = bridgeCall {
    val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_bytecode_methods_set_method_access_flags(m.toInt(), flags.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> MethodEdit.fromReader(__boltffi_reader) })
}

internal fun cloneMethod(m: UInt, newName: String?): UInt = bridgeCall {
    val __boltffi_newName_wire = WireWriterPool.acquire(1 + (newName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_newName_writer = __boltffi_newName_wire.writer
    __boltffi_newName_writer.writeOptionalValue(newName, { __boltffi_newName_writer, __boltffi_value_0 -> __boltffi_newName_writer.writeString(__boltffi_value_0) })
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_methods_clone_method(m.toInt(), __boltffi_newName_wire.directBuffer(), __boltffi_newName_wire.size()).toUInt()
    } finally {
        __boltffi_newName_wire.close()
    }
}

internal fun replaceBody(m: UInt, registersSize: UShort, outsSize: UShort, insns: List<Instruction>) = bridgeCall {
    val __boltffi_insns_wire = WireWriterPool.acquire(4 + insns.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_insns_writer = __boltffi_insns_wire.writer
    __boltffi_insns_writer.writeSequence(insns, insns.size, { __boltffi_insns_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_insns_writer) })
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_bytecode_mutation_replace_body(m.toInt(), registersSize.toShort(), outsSize.toShort(), __boltffi_insns_wire.directBuffer(), __boltffi_insns_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_insns_wire.close()
    }
}

internal fun insertInstructions(m: UInt, index: UInt, insns: List<Instruction>): MethodEdit = bridgeCall {
    val __boltffi_insns_wire = WireWriterPool.acquire(4 + insns.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_insns_writer = __boltffi_insns_wire.writer
    __boltffi_insns_writer.writeSequence(insns, insns.size, { __boltffi_insns_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_insns_writer) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_bytecode_mutation_insert_instructions(m.toInt(), index.toInt(), __boltffi_insns_wire.directBuffer(), __boltffi_insns_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall MethodEdit.fromReader(__boltffi_reader)
    } finally {
        __boltffi_insns_wire.close()
    }
}

internal fun replaceInstruction(m: UInt, index: UInt, insns: List<Instruction>): MethodEdit = bridgeCall {
    val __boltffi_insns_wire = WireWriterPool.acquire(4 + insns.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_insns_writer = __boltffi_insns_wire.writer
    __boltffi_insns_writer.writeSequence(insns, insns.size, { __boltffi_insns_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_insns_writer) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_bytecode_mutation_replace_instruction(m.toInt(), index.toInt(), __boltffi_insns_wire.directBuffer(), __boltffi_insns_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall MethodEdit.fromReader(__boltffi_reader)
    } finally {
        __boltffi_insns_wire.close()
    }
}

internal fun removeInstructions(m: UInt, index: UInt, count: UInt): MethodEdit = bridgeCall {
    val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_bytecode_mutation_remove_instructions(m.toInt(), index.toInt(), count.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall MethodEdit.fromReader(__boltffi_reader)
}

internal fun isAddedDex(d: UInt): Boolean = bridgeCall {
    return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_pools_is_added_dex(d.toInt())
}

internal fun requestDexFolding() = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_bytecode_pools_request_dex_folding()
}

internal fun indexOfFirst(m: UInt, start: UInt, op: UShort): UInt? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first(m.toInt(), start.toInt(), op.toShort()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU32()
}

internal fun indexOfFirstReversed(m: UInt, start: UInt, op: UShort): UInt? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_reversed(m.toInt(), start.toInt(), op.toShort()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU32()
}

internal fun indexOfFirstLiteral(m: UInt, literal: Long): UInt? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_literal(m.toInt(), literal) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU32()
}

internal fun indexOfFirstLiteralReversed(m: UInt, literal: Long): UInt? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_literal_reversed(m.toInt(), literal) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU32()
}

internal fun indexOfFirstString(m: UInt, s: String): UInt? = bridgeCall {
    val __boltffi_s_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(s))
    val __boltffi_s_writer = __boltffi_s_wire.writer
    __boltffi_s_writer.writeString(s)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_string(m.toInt(), __boltffi_s_wire.directBuffer(), __boltffi_s_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_s_wire.close()
    }
}

internal fun indexOfFirstStringWithPrefix(m: UInt, prefix: String): UInt? = bridgeCall {
    val __boltffi_prefix_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(prefix))
    val __boltffi_prefix_writer = __boltffi_prefix_wire.writer
    __boltffi_prefix_writer.writeString(prefix)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_string_with_prefix(m.toInt(), __boltffi_prefix_wire.directBuffer(), __boltffi_prefix_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_prefix_wire.close()
    }
}

internal fun indexOfFirstStringContaining(m: UInt, part: String): UInt? = bridgeCall {
    val __boltffi_part_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(part))
    val __boltffi_part_writer = __boltffi_part_wire.writer
    __boltffi_part_writer.writeString(part)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_string_containing(m.toInt(), __boltffi_part_wire.directBuffer(), __boltffi_part_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_part_wire.close()
    }
}

internal fun findAllIndices(m: UInt, op: UShort): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_find_all_indices(m.toInt(), op.toShort()) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun indexOfFirstMethodCall(m: UInt, definingClass: String, methodName: String, start: UInt): UInt? = bridgeCall {
    val __boltffi_definingClass_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(definingClass))
    val __boltffi_definingClass_writer = __boltffi_definingClass_wire.writer
    __boltffi_definingClass_writer.writeString(definingClass)
    val __boltffi_methodName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(methodName))
    val __boltffi_methodName_writer = __boltffi_methodName_wire.writer
    __boltffi_methodName_writer.writeString(methodName)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_method_call(m.toInt(), __boltffi_definingClass_wire.directBuffer(), __boltffi_definingClass_wire.size(), __boltffi_methodName_wire.directBuffer(), __boltffi_methodName_wire.size(), start.toInt()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_definingClass_wire.close()
        __boltffi_methodName_wire.close()
    }
}

internal fun indexOfFirstFieldAccess(m: UInt, op: Int, fieldType: String?, definingClass: String?, start: UInt): UInt? = bridgeCall {
    val __boltffi_fieldType_wire = WireWriterPool.acquire(1 + (fieldType?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_fieldType_writer = __boltffi_fieldType_wire.writer
    __boltffi_fieldType_writer.writeOptionalValue(fieldType, { __boltffi_fieldType_writer, __boltffi_value_0 -> __boltffi_fieldType_writer.writeString(__boltffi_value_0) })
    val __boltffi_definingClass_wire = WireWriterPool.acquire(1 + (definingClass?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_definingClass_writer = __boltffi_definingClass_wire.writer
    __boltffi_definingClass_writer.writeOptionalValue(definingClass, { __boltffi_definingClass_writer, __boltffi_value_0 -> __boltffi_definingClass_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_first_field_access(m.toInt(), op, __boltffi_fieldType_wire.directBuffer(), __boltffi_fieldType_wire.size(), __boltffi_definingClass_wire.directBuffer(), __boltffi_definingClass_wire.size(), start.toInt()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalU32()
    } finally {
        __boltffi_fieldType_wire.close()
        __boltffi_definingClass_wire.close()
    }
}

internal fun indexOfOpcodeSequence(m: UInt, opcodes: IntArray, start: UInt): UInt? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_positions_index_of_opcode_sequence(m.toInt(), opcodes, start.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU32()
}

internal fun ensureOutsSize(m: UInt, minOutsSize: UShort) = bridgeCall {
    Native.boltffi_function_reseam_patcher_bridge_bytecode_registers_ensure_outs_size(m.toInt(), minOutsSize.toShort())
}

internal fun growLocalRegisters(m: UInt, additionalLocals: UShort, `protected`: UShortArray): MethodEdit = bridgeCall {
    val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_bytecode_registers_grow_local_registers(m.toInt(), additionalLocals.toShort(), `protected`.asShortArray()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall MethodEdit.fromReader(__boltffi_reader)
}

internal fun findFreeRegister(m: UInt, atIndex: UInt, exclude: UShortArray): UShort? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_registers_find_free_register(m.toInt(), atIndex.toInt(), exclude.asShortArray()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalU16()
}

internal fun registerWriters(m: UInt, index: UInt, register: UShort): RegisterWriters? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_registers_register_writers(m.toInt(), index.toInt(), register.toShort()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> RegisterWriters.fromReader(__boltffi_reader) })
}

internal fun instructionJumps(m: UInt, index: UInt): InstructionJumps? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_registers_instruction_jumps(m.toInt(), index.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> InstructionJumps.fromReader(__boltffi_reader) })
}

internal fun jumpSources(m: UInt, index: UInt): UIntArray? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_registers_jump_sources(m.toInt(), index.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readUIntArray() })
}

internal fun replaceStrings(m: UInt, old: String, new: String): UInt = bridgeCall {
    val __boltffi_old_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(old))
    val __boltffi_old_writer = __boltffi_old_wire.writer
    __boltffi_old_writer.writeString(old)
    val __boltffi_new_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(new))
    val __boltffi_new_writer = __boltffi_new_wire.writer
    __boltffi_new_writer.writeString(new)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_replace_operands_replace_strings(m.toInt(), __boltffi_old_wire.directBuffer(), __boltffi_old_wire.size(), __boltffi_new_wire.directBuffer(), __boltffi_new_wire.size()).toUInt()
    } finally {
        __boltffi_old_wire.close()
        __boltffi_new_wire.close()
    }
}

internal fun replaceLiterals(m: UInt, old: Long, new: Long): UInt = bridgeCall {
    return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_replace_operands_replace_literals(m.toInt(), old, new).toUInt()
}

internal fun replaceMethodCall(m: UInt, index: UInt, newClass: String, newName: String, newProto: String): Boolean = bridgeCall {
    val __boltffi_newClass_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(newClass))
    val __boltffi_newClass_writer = __boltffi_newClass_wire.writer
    __boltffi_newClass_writer.writeString(newClass)
    val __boltffi_newName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(newName))
    val __boltffi_newName_writer = __boltffi_newName_wire.writer
    __boltffi_newName_writer.writeString(newName)
    val __boltffi_newProto_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(newProto))
    val __boltffi_newProto_writer = __boltffi_newProto_wire.writer
    __boltffi_newProto_writer.writeString(newProto)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_replace_operands_replace_method_call(m.toInt(), index.toInt(), __boltffi_newClass_wire.directBuffer(), __boltffi_newClass_wire.size(), __boltffi_newName_wire.directBuffer(), __boltffi_newName_wire.size(), __boltffi_newProto_wire.directBuffer(), __boltffi_newProto_wire.size())
    } finally {
        __boltffi_newClass_wire.close()
        __boltffi_newName_wire.close()
        __boltffi_newProto_wire.close()
    }
}

internal fun getInstructions(m: UInt): List<Instruction> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_get_instructions(m.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> Instruction.fromReader(__boltffi_reader) })
}

internal fun methodReferences(m: UInt): List<MethodRef> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_method_references(m.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> MethodRef.fromReader(__boltffi_reader) })
}

internal fun findMethodsByStringPrefix(prefix: String): UIntArray = bridgeCall {
    val __boltffi_prefix_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(prefix))
    val __boltffi_prefix_writer = __boltffi_prefix_wire.writer
    __boltffi_prefix_writer.writeString(prefix)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_methods_by_string_prefix(__boltffi_prefix_wire.directBuffer(), __boltffi_prefix_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_prefix_wire.close()
    }
}

internal fun findMethodsByStringPart(part: String): UIntArray = bridgeCall {
    val __boltffi_part_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(part))
    val __boltffi_part_writer = __boltffi_part_wire.writer
    __boltffi_part_writer.writeString(part)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_methods_by_string_part(__boltffi_part_wire.directBuffer(), __boltffi_part_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_part_wire.close()
    }
}

internal fun countFollowingCheckCast(sites: List<InstructionHit>, typeDescriptor: String, lookAhead: UInt): UInt = bridgeCall {
    val __boltffi_typeDescriptor_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(typeDescriptor))
    val __boltffi_typeDescriptor_writer = __boltffi_typeDescriptor_wire.writer
    __boltffi_typeDescriptor_writer.writeString(typeDescriptor)
    try {
        return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_bytecode_search_count_following_check_cast(DirectVectorCodec.writeRecordList(sites, 8, { item, buffer, offset -> item.writeTo(buffer, offset) }), __boltffi_typeDescriptor_wire.directBuffer(), __boltffi_typeDescriptor_wire.size(), lookAhead.toInt()).toUInt()
    } finally {
        __boltffi_typeDescriptor_wire.close()
    }
}

internal fun findInstructionsByLiteral(literal: Long): List<InstructionHit> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_literal(literal) ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readRecordList(__boltffi_result, 8, { buffer, offset -> InstructionHit.fromBuffer(buffer, offset) })
}

internal fun findInstructionsByString(s: String): List<InstructionHit> = bridgeCall {
    val __boltffi_s_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(s))
    val __boltffi_s_writer = __boltffi_s_wire.writer
    __boltffi_s_writer.writeString(s)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_string(__boltffi_s_wire.directBuffer(), __boltffi_s_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readRecordList(__boltffi_result, 8, { buffer, offset -> InstructionHit.fromBuffer(buffer, offset) })
    } finally {
        __boltffi_s_wire.close()
    }
}

internal fun findInstructionsByStringContains(substring: String): List<InstructionHit> = bridgeCall {
    val __boltffi_substring_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(substring))
    val __boltffi_substring_writer = __boltffi_substring_wire.writer
    __boltffi_substring_writer.writeString(substring)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_string_contains(__boltffi_substring_wire.directBuffer(), __boltffi_substring_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readRecordList(__boltffi_result, 8, { buffer, offset -> InstructionHit.fromBuffer(buffer, offset) })
    } finally {
        __boltffi_substring_wire.close()
    }
}

internal fun findInstructionsByStringPrefix(prefix: String): List<InstructionHit> = bridgeCall {
    val __boltffi_prefix_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(prefix))
    val __boltffi_prefix_writer = __boltffi_prefix_wire.writer
    __boltffi_prefix_writer.writeString(prefix)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_instructions_by_string_prefix(__boltffi_prefix_wire.directBuffer(), __boltffi_prefix_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readRecordList(__boltffi_result, 8, { buffer, offset -> InstructionHit.fromBuffer(buffer, offset) })
    } finally {
        __boltffi_prefix_wire.close()
    }
}

internal fun allMethodHandles(): UIntArray = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_all_method_handles() ?: throw IllegalStateException("null buffer returned")
    return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
}

internal fun instructionStringRef(m: UInt, index: UInt): String? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_instruction_string_ref(m.toInt(), index.toInt()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
}

internal fun findCallsMatching(pattern: MethodPattern): List<InstructionHit> = bridgeCall {
    val __boltffi_pattern_wire = WireWriterPool.acquire(pattern.wireSize())
    val __boltffi_pattern_writer = __boltffi_pattern_wire.writer
    pattern.writeTo(__boltffi_pattern_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_calls_matching(__boltffi_pattern_wire.directBuffer(), __boltffi_pattern_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readRecordList(__boltffi_result, 8, { buffer, offset -> InstructionHit.fromBuffer(buffer, offset) })
    } finally {
        __boltffi_pattern_wire.close()
    }
}

internal fun findCallsIn(m: UInt, pattern: MethodPattern): UIntArray = bridgeCall {
    val __boltffi_pattern_wire = WireWriterPool.acquire(pattern.wireSize())
    val __boltffi_pattern_writer = __boltffi_pattern_wire.writer
    pattern.writeTo(__boltffi_pattern_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_calls_in(m.toInt(), __boltffi_pattern_wire.directBuffer(), __boltffi_pattern_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_pattern_wire.close()
    }
}

internal fun findFieldAccessesMatching(pattern: FieldPattern): List<InstructionHit> = bridgeCall {
    val __boltffi_pattern_wire = WireWriterPool.acquire(pattern.wireSize())
    val __boltffi_pattern_writer = __boltffi_pattern_wire.writer
    pattern.writeTo(__boltffi_pattern_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_field_accesses_matching(__boltffi_pattern_wire.directBuffer(), __boltffi_pattern_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readRecordList(__boltffi_result, 8, { buffer, offset -> InstructionHit.fromBuffer(buffer, offset) })
    } finally {
        __boltffi_pattern_wire.close()
    }
}

internal fun findFieldAccessesIn(m: UInt, pattern: FieldPattern): UIntArray = bridgeCall {
    val __boltffi_pattern_wire = WireWriterPool.acquire(pattern.wireSize())
    val __boltffi_pattern_writer = __boltffi_pattern_wire.writer
    pattern.writeTo(__boltffi_pattern_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_bytecode_search_find_field_accesses_in(m.toInt(), __boltffi_pattern_wire.directBuffer(), __boltffi_pattern_wire.size()) ?: throw IllegalStateException("null buffer returned")
        return@bridgeCall DirectVectorCodec.readUIntArray(__boltffi_result)
    } finally {
        __boltffi_pattern_wire.close()
    }
}

/**
 * Returns changes since a reader's revision. Readers older than the bounded
 * journal receive `None` and must discard all cached data, just as for a
 * structural mutation. `Some` lists only the methods that changed.
 */
internal fun mutationChanges(since: ULong): UIntArray? = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_changes_mutation_changes(since.toLong()) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readUIntArray() })
}

internal fun mutationRevision(): ULong = bridgeCall {
    return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_changes_mutation_revision().toULong()
}

internal fun hermesVersion(): UInt = bridgeCall {
    return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_hermes_hermes_version() } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
}

internal fun hermesFindFunction(name: String?, strings: List<String>, parameters: UInt?): UInt = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(1 + (name?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeOptionalValue(name, { __boltffi_name_writer, __boltffi_value_0 -> __boltffi_name_writer.writeString(__boltffi_value_0) })
    val __boltffi_strings_wire = WireWriterPool.acquire(4 + strings.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_strings_writer = __boltffi_strings_wire.writer
    __boltffi_strings_writer.writeSequence(strings, strings.size, { __boltffi_strings_writer, __boltffi_value_0 -> __boltffi_strings_writer.writeString(__boltffi_value_0) })
    val __boltffi_parameters_wire = WireWriterPool.acquire(if (parameters == null) 1 else 5)
    val __boltffi_parameters_writer = __boltffi_parameters_wire.writer
    __boltffi_parameters_writer.writeOptionalU32(parameters)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_hermes_hermes_find_function(__boltffi_name_wire.directBuffer(), __boltffi_name_wire.size(), __boltffi_strings_wire.directBuffer(), __boltffi_strings_wire.size(), __boltffi_parameters_wire.directBuffer(), __boltffi_parameters_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_name_wire.close()
        __boltffi_strings_wire.close()
        __boltffi_parameters_wire.close()
    }
}

/**
 * The app modules the bundle's JavaScript extension `name` imports, by specifier.
 */
internal fun hermesModuleImports(name: String): List<String> = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_hermes_hermes_module_imports(__boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun hermesHook(handle: UInt, kind: HermesHookKind, code: HermesCode) = bridgeCall {
    val __boltffi_code_wire = WireWriterPool.acquire(code.wireSize())
    val __boltffi_code_writer = __boltffi_code_wire.writer
    code.writeTo(__boltffi_code_writer)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_hermes_hermes_hook(handle.toInt(), kind.value, __boltffi_code_wire.directBuffer(), __boltffi_code_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_code_wire.close()
    }
}

internal fun runningBundle(): RunningBundleInfo = bridgeCall {
    val __boltffi_result = try { Native.boltffi_function_reseam_patcher_bridge_identity_running_bundle() } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } } ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall RunningBundleInfo.fromReader(__boltffi_reader)
}

internal fun reportTarget(matches: List<String>, winner: String?, many: Boolean, considered: UInt, reasons: List<String>, nearMisses: List<String>, failure: String?) = bridgeCall {
    val __boltffi_matches_wire = WireWriterPool.acquire(4 + matches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_matches_writer = __boltffi_matches_wire.writer
    __boltffi_matches_writer.writeSequence(matches, matches.size, { __boltffi_matches_writer, __boltffi_value_0 -> __boltffi_matches_writer.writeString(__boltffi_value_0) })
    val __boltffi_winner_wire = WireWriterPool.acquire(1 + (winner?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_winner_writer = __boltffi_winner_wire.writer
    __boltffi_winner_writer.writeOptionalValue(winner, { __boltffi_winner_writer, __boltffi_value_0 -> __boltffi_winner_writer.writeString(__boltffi_value_0) })
    val __boltffi_reasons_wire = WireWriterPool.acquire(4 + reasons.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_reasons_writer = __boltffi_reasons_wire.writer
    __boltffi_reasons_writer.writeSequence(reasons, reasons.size, { __boltffi_reasons_writer, __boltffi_value_0 -> __boltffi_reasons_writer.writeString(__boltffi_value_0) })
    val __boltffi_nearMisses_wire = WireWriterPool.acquire(4 + nearMisses.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_nearMisses_writer = __boltffi_nearMisses_wire.writer
    __boltffi_nearMisses_writer.writeSequence(nearMisses, nearMisses.size, { __boltffi_nearMisses_writer, __boltffi_value_0 -> __boltffi_nearMisses_writer.writeString(__boltffi_value_0) })
    val __boltffi_failure_wire = WireWriterPool.acquire(1 + (failure?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_failure_writer = __boltffi_failure_wire.writer
    __boltffi_failure_writer.writeOptionalValue(failure, { __boltffi_failure_writer, __boltffi_value_0 -> __boltffi_failure_writer.writeString(__boltffi_value_0) })
    try {
        Native.boltffi_function_reseam_patcher_bridge_inspection_report_target(__boltffi_matches_wire.directBuffer(), __boltffi_matches_wire.size(), __boltffi_winner_wire.directBuffer(), __boltffi_winner_wire.size(), many, considered.toInt(), __boltffi_reasons_wire.directBuffer(), __boltffi_reasons_wire.size(), __boltffi_nearMisses_wire.directBuffer(), __boltffi_nearMisses_wire.size(), __boltffi_failure_wire.directBuffer(), __boltffi_failure_wire.size())
    } finally {
        __boltffi_matches_wire.close()
        __boltffi_winner_wire.close()
        __boltffi_reasons_wire.close()
        __boltffi_nearMisses_wire.close()
        __boltffi_failure_wire.close()
    }
}

internal fun reportOutput(text: String) = bridgeCall {
    val __boltffi_text_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(text))
    val __boltffi_text_writer = __boltffi_text_wire.writer
    __boltffi_text_writer.writeString(text)
    try {
        Native.boltffi_function_reseam_patcher_bridge_inspection_report_output(__boltffi_text_wire.directBuffer(), __boltffi_text_wire.size())
    } finally {
        __boltffi_text_wire.close()
    }
}

/**
 * Whether patch runs on this thread report how their targets resolve, which
 * only a check of a bundle's targets asks for.
 */
internal fun recordingResolutions(): Boolean = bridgeCall {
    return@bridgeCall Native.boltffi_function_reseam_patcher_bridge_inspection_recording_resolutions()
}

internal fun reportResolution(target: String, matches: List<String>, winner: String?, many: Boolean, considered: UInt, reasons: List<String>, nearMisses: List<String>, failure: String?) = bridgeCall {
    val __boltffi_target_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(target))
    val __boltffi_target_writer = __boltffi_target_wire.writer
    __boltffi_target_writer.writeString(target)
    val __boltffi_matches_wire = WireWriterPool.acquire(4 + matches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_matches_writer = __boltffi_matches_wire.writer
    __boltffi_matches_writer.writeSequence(matches, matches.size, { __boltffi_matches_writer, __boltffi_value_0 -> __boltffi_matches_writer.writeString(__boltffi_value_0) })
    val __boltffi_winner_wire = WireWriterPool.acquire(1 + (winner?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_winner_writer = __boltffi_winner_wire.writer
    __boltffi_winner_writer.writeOptionalValue(winner, { __boltffi_winner_writer, __boltffi_value_0 -> __boltffi_winner_writer.writeString(__boltffi_value_0) })
    val __boltffi_reasons_wire = WireWriterPool.acquire(4 + reasons.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_reasons_writer = __boltffi_reasons_wire.writer
    __boltffi_reasons_writer.writeSequence(reasons, reasons.size, { __boltffi_reasons_writer, __boltffi_value_0 -> __boltffi_reasons_writer.writeString(__boltffi_value_0) })
    val __boltffi_nearMisses_wire = WireWriterPool.acquire(4 + nearMisses.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_nearMisses_writer = __boltffi_nearMisses_wire.writer
    __boltffi_nearMisses_writer.writeSequence(nearMisses, nearMisses.size, { __boltffi_nearMisses_writer, __boltffi_value_0 -> __boltffi_nearMisses_writer.writeString(__boltffi_value_0) })
    val __boltffi_failure_wire = WireWriterPool.acquire(1 + (failure?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_failure_writer = __boltffi_failure_wire.writer
    __boltffi_failure_writer.writeOptionalValue(failure, { __boltffi_failure_writer, __boltffi_value_0 -> __boltffi_failure_writer.writeString(__boltffi_value_0) })
    try {
        Native.boltffi_function_reseam_patcher_bridge_inspection_report_resolution(__boltffi_target_wire.directBuffer(), __boltffi_target_wire.size(), __boltffi_matches_wire.directBuffer(), __boltffi_matches_wire.size(), __boltffi_winner_wire.directBuffer(), __boltffi_winner_wire.size(), many, considered.toInt(), __boltffi_reasons_wire.directBuffer(), __boltffi_reasons_wire.size(), __boltffi_nearMisses_wire.directBuffer(), __boltffi_nearMisses_wire.size(), __boltffi_failure_wire.directBuffer(), __boltffi_failure_wire.size())
    } finally {
        __boltffi_target_wire.close()
        __boltffi_matches_wire.close()
        __boltffi_winner_wire.close()
        __boltffi_reasons_wire.close()
        __boltffi_nearMisses_wire.close()
        __boltffi_failure_wire.close()
    }
}

internal fun logInfo(msg: String) = bridgeCall {
    val __boltffi_msg_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(msg))
    val __boltffi_msg_writer = __boltffi_msg_wire.writer
    __boltffi_msg_writer.writeString(msg)
    try {
        Native.boltffi_function_reseam_patcher_bridge_log_host_log_info(__boltffi_msg_wire.directBuffer(), __boltffi_msg_wire.size())
    } finally {
        __boltffi_msg_wire.close()
    }
}

internal fun logWarn(msg: String) = bridgeCall {
    val __boltffi_msg_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(msg))
    val __boltffi_msg_writer = __boltffi_msg_wire.writer
    __boltffi_msg_writer.writeString(msg)
    try {
        Native.boltffi_function_reseam_patcher_bridge_log_host_log_warn(__boltffi_msg_wire.directBuffer(), __boltffi_msg_wire.size())
    } finally {
        __boltffi_msg_wire.close()
    }
}

internal fun logDebug(msg: String) = bridgeCall {
    val __boltffi_msg_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(msg))
    val __boltffi_msg_writer = __boltffi_msg_wire.writer
    __boltffi_msg_writer.writeString(msg)
    try {
        Native.boltffi_function_reseam_patcher_bridge_log_host_log_debug(__boltffi_msg_wire.directBuffer(), __boltffi_msg_wire.size())
    } finally {
        __boltffi_msg_wire.close()
    }
}

internal fun nativeFindFunction(library: String, abi: NativeLibraryAbi?, symbol: String?, strings: List<String>, bytes: List<NativeBytes>, nth: UInt?): UInt = bridgeCall {
    val __boltffi_library_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(library))
    val __boltffi_library_writer = __boltffi_library_wire.writer
    __boltffi_library_writer.writeString(library)
    val __boltffi_abi_wire = WireWriterPool.acquire(1 + (abi?.let { __boltffi_value_0 -> 4 } ?: 0))
    val __boltffi_abi_writer = __boltffi_abi_wire.writer
    __boltffi_abi_writer.writeOptionalValue(abi, { __boltffi_abi_writer, __boltffi_value_0 -> __boltffi_abi_writer.writeI32(__boltffi_value_0.value) })
    val __boltffi_symbol_wire = WireWriterPool.acquire(1 + (symbol?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_symbol_writer = __boltffi_symbol_wire.writer
    __boltffi_symbol_writer.writeOptionalValue(symbol, { __boltffi_symbol_writer, __boltffi_value_0 -> __boltffi_symbol_writer.writeString(__boltffi_value_0) })
    val __boltffi_strings_wire = WireWriterPool.acquire(4 + strings.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_strings_writer = __boltffi_strings_wire.writer
    __boltffi_strings_writer.writeSequence(strings, strings.size, { __boltffi_strings_writer, __boltffi_value_0 -> __boltffi_strings_writer.writeString(__boltffi_value_0) })
    val __boltffi_bytes_wire = WireWriterPool.acquire(4 + bytes.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_bytes_writer = __boltffi_bytes_wire.writer
    __boltffi_bytes_writer.writeSequence(bytes, bytes.size, { __boltffi_bytes_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_bytes_writer) })
    val __boltffi_nth_wire = WireWriterPool.acquire(if (nth == null) 1 else 5)
    val __boltffi_nth_writer = __boltffi_nth_wire.writer
    __boltffi_nth_writer.writeOptionalU32(nth)
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_native_native_find_function(__boltffi_library_wire.directBuffer(), __boltffi_library_wire.size(), __boltffi_abi_wire.directBuffer(), __boltffi_abi_wire.size(), __boltffi_symbol_wire.directBuffer(), __boltffi_symbol_wire.size(), __boltffi_strings_wire.directBuffer(), __boltffi_strings_wire.size(), __boltffi_bytes_wire.directBuffer(), __boltffi_bytes_wire.size(), __boltffi_nth_wire.directBuffer(), __boltffi_nth_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_library_wire.close()
        __boltffi_abi_wire.close()
        __boltffi_symbol_wire.close()
        __boltffi_strings_wire.close()
        __boltffi_bytes_wire.close()
        __boltffi_nth_wire.close()
    }
}

internal fun nativeFindBranch(function: UInt, bytes: List<NativeBytes>): UInt = bridgeCall {
    val __boltffi_bytes_wire = WireWriterPool.acquire(4 + bytes.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_bytes_writer = __boltffi_bytes_wire.writer
    __boltffi_bytes_writer.writeSequence(bytes, bytes.size, { __boltffi_bytes_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_bytes_writer) })
    try {
        return@bridgeCall try { Native.boltffi_function_reseam_patcher_bridge_native_native_find_branch(function.toInt(), __boltffi_bytes_wire.directBuffer(), __boltffi_bytes_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }.toUInt()
    } finally {
        __boltffi_bytes_wire.close()
    }
}

internal fun nativeAlwaysReturn(function: UInt, value: Int) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_native_native_always_return(function.toInt(), value) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun nativeReplaceBytes(function: UInt, offset: ULong, bytes: ByteArray) = bridgeCall {
    val __boltffi_bytes_wire = WireWriterPool.acquire(4 + bytes.size)
    val __boltffi_bytes_writer = __boltffi_bytes_wire.writer
    __boltffi_bytes_writer.writeBytes(bytes)
    try {
        try { Native.boltffi_function_reseam_patcher_bridge_native_native_replace_bytes(function.toInt(), offset.toLong(), __boltffi_bytes_wire.directBuffer(), __boltffi_bytes_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
    } finally {
        __boltffi_bytes_wire.close()
    }
}

internal fun nativeAlwaysTake(branch: UInt) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_native_native_always_take(branch.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun nativeNeverTake(branch: UInt) = bridgeCall {
    try { Native.boltffi_function_reseam_patcher_bridge_native_native_never_take(branch.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun optionGetString(key: String): String? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_get_string(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionGetBool(key: String): Boolean? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_get_bool(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalBool()
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionGetInt(key: String): Long? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_get_int(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalI64()
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionGetFloat(key: String): Double? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_get_float(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalF64()
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionGetStringList(key: String): List<String>? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_get_string_list(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() }) })
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionGetPath(key: String): String? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_get_path(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readString() })
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionListPathContents(key: String): List<String>? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_list_path_contents(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() }) })
    } finally {
        __boltffi_key_wire.close()
    }
}

internal fun optionReadPathFile(key: String, relativePath: String): ByteArray? = bridgeCall {
    val __boltffi_key_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(key))
    val __boltffi_key_writer = __boltffi_key_wire.writer
    __boltffi_key_writer.writeString(key)
    val __boltffi_relativePath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(relativePath))
    val __boltffi_relativePath_writer = __boltffi_relativePath_wire.writer
    __boltffi_relativePath_writer.writeString(relativePath)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_options_option_read_path_file(__boltffi_key_wire.directBuffer(), __boltffi_key_wire.size(), __boltffi_relativePath_wire.directBuffer(), __boltffi_relativePath_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readBytes() })
    } finally {
        __boltffi_key_wire.close()
        __boltffi_relativePath_wire.close()
    }
}

internal fun outputComponents(): List<String> = bridgeCall {
    val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_output_output_components() ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return@bridgeCall __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
}

internal fun outputPath(component: String?): String = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_output_output_path(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readString()
    } finally {
        __boltffi_component_wire.close()
    }
}

internal fun outputReplace(component: String?, replacement: String) = bridgeCall {
    val __boltffi_component_wire = WireWriterPool.acquire(1 + (component?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0))
    val __boltffi_component_writer = __boltffi_component_wire.writer
    __boltffi_component_writer.writeOptionalValue(component, { __boltffi_component_writer, __boltffi_value_0 -> __boltffi_component_writer.writeString(__boltffi_value_0) })
    val __boltffi_replacement_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(replacement))
    val __boltffi_replacement_writer = __boltffi_replacement_wire.writer
    __boltffi_replacement_writer.writeString(replacement)
    try {
        Native.boltffi_function_reseam_patcher_bridge_output_output_replace(__boltffi_component_wire.directBuffer(), __boltffi_component_wire.size(), __boltffi_replacement_wire.directBuffer(), __boltffi_replacement_wire.size())
    } finally {
        __boltffi_component_wire.close()
        __boltffi_replacement_wire.close()
    }
}

internal fun outputTempFile(name: String): String = bridgeCall {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_output_output_temp_file(__boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readString()
    } finally {
        __boltffi_name_wire.close()
    }
}

internal fun bundleFilePath(bundleRelative: String): String = bridgeCall {
    val __boltffi_bundleRelative_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(bundleRelative))
    val __boltffi_bundleRelative_writer = __boltffi_bundleRelative_wire.writer
    __boltffi_bundleRelative_writer.writeString(bundleRelative)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_patcher_bridge_output_bundle_file_path(__boltffi_bundleRelative_wire.directBuffer(), __boltffi_bundleRelative_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return@bridgeCall __boltffi_reader.readString()
    } finally {
        __boltffi_bundleRelative_wire.close()
    }
}

internal fun checkCall() {
    try { Native.boltffi_function_reseam_patcher_bridge_run_state_check_call() } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

internal fun checkInvocation() {
    try { Native.boltffi_function_reseam_patcher_bridge_run_state_check_invocation() } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw FfiException(__boltffi_error_reader.readString()) } }
}

private inline fun <T> bridgeCall(block: () -> T): T =
    try { block() } catch (error: BoltFfiErrorBufferException) {
        throw FfiException(WireReader(error.bytes).readString())
    }
