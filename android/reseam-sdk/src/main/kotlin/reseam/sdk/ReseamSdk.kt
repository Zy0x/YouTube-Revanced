@file:OptIn(kotlin.ExperimentalUnsignedTypes::class)

package app.reseam.sdk

private object Utf8Codec {
    fun maxBytes(value: String): Int = value.length * 3
}

private val <First, Second> Pair<First, Second>.field0: First get() = first
private val <First, Second> Pair<First, Second>.field1: Second get() = second
private val <First, Second, Third> Triple<First, Second, Third>.field0: First get() = first
private val <First, Second, Third> Triple<First, Second, Third>.field1: Second get() = second
private val <First, Second, Third> Triple<First, Second, Third>.field2: Third get() = third

class FfiException(message: String) : RuntimeException(message)

internal class BoltFfiErrorBufferException(val bytes: ByteArray) : RuntimeException("BoltFFI call failed")

private object DirectVectorCodec {
    fun readBooleanArray(bytes: ByteArray): BooleanArray =
        BooleanArray(bytes.size) { index -> bytes[index] != 0.toByte() }

    fun readByteArray(bytes: ByteArray): ByteArray = bytes

    fun writeBooleanArray(values: BooleanArray): ByteArray =
        ByteArray(values.size) { index -> if (values[index]) 1.toByte() else 0.toByte() }

    fun writeByteArray(values: ByteArray): ByteArray = values

    fun readShortArray(bytes: ByteArray): ShortArray {
        val values = ShortArray(elementCount(bytes, 2))
        nativeBuffer(bytes).asShortBuffer().get(values)
        return values
    }

    fun readUShortArray(bytes: ByteArray): UShortArray =
        readShortArray(bytes).toUShortArray()

    fun writeShortArray(values: ShortArray): ByteArray {
        val bytes = ByteArray(values.size * 2)
        nativeBuffer(bytes).asShortBuffer().put(values)
        return bytes
    }

    fun writeUShortArray(values: UShortArray): ByteArray =
        writeShortArray(values.asShortArray())

    fun readIntArray(bytes: ByteArray): IntArray {
        val values = IntArray(elementCount(bytes, 4))
        nativeBuffer(bytes).asIntBuffer().get(values)
        return values
    }

    fun readUIntArray(bytes: ByteArray): UIntArray =
        readIntArray(bytes).toUIntArray()

    fun writeIntArray(values: IntArray): ByteArray {
        val bytes = ByteArray(values.size * 4)
        nativeBuffer(bytes).asIntBuffer().put(values)
        return bytes
    }

    fun writeUIntArray(values: UIntArray): ByteArray =
        writeIntArray(values.asIntArray())

    fun readLongArray(bytes: ByteArray): LongArray {
        val values = LongArray(elementCount(bytes, 8))
        nativeBuffer(bytes).asLongBuffer().get(values)
        return values
    }

    fun readULongArray(bytes: ByteArray): ULongArray =
        readLongArray(bytes).toULongArray()

    fun writeLongArray(values: LongArray): ByteArray {
        val bytes = ByteArray(values.size * 8)
        nativeBuffer(bytes).asLongBuffer().put(values)
        return bytes
    }

    fun writeULongArray(values: ULongArray): ByteArray =
        writeLongArray(values.asLongArray())

    fun readFloatArray(bytes: ByteArray): FloatArray {
        val values = FloatArray(elementCount(bytes, 4))
        nativeBuffer(bytes).asFloatBuffer().get(values)
        return values
    }

    fun writeFloatArray(values: FloatArray): ByteArray {
        val bytes = ByteArray(values.size * 4)
        nativeBuffer(bytes).asFloatBuffer().put(values)
        return bytes
    }

    fun readDoubleArray(bytes: ByteArray): DoubleArray {
        val values = DoubleArray(elementCount(bytes, 8))
        nativeBuffer(bytes).asDoubleBuffer().get(values)
        return values
    }

    fun writeDoubleArray(values: DoubleArray): ByteArray {
        val bytes = ByteArray(values.size * 8)
        nativeBuffer(bytes).asDoubleBuffer().put(values)
        return bytes
    }

    private fun nativeBuffer(bytes: ByteArray): java.nio.ByteBuffer =
        java.nio.ByteBuffer
            .wrap(bytes)
            .order(java.nio.ByteOrder.nativeOrder())

    private fun elementCount(bytes: ByteArray, width: Int): Int {
        require(bytes.size % width == 0)
        return bytes.size / width
    }
}

internal class WireReader(private val bytes: ByteArray) {
    private var position = 0

    fun skip(count: Int): WireReader {
        if (count > bytes.size - position) {
            throw IndexOutOfBoundsException("Wire read past the end of the payload")
        }
        position += count
        return this
    }

    fun readBool(): Boolean = readI8() != 0.toByte()

    fun readI8(): Byte {
        val value = bytes[position]
        position += 1
        return value
    }

    fun readU8(): UByte = readI8().toUByte()

    fun readI16(): Short {
        val value =
            (bytes[position].toInt() and 0xff) or
                ((bytes[position + 1].toInt() and 0xff) shl 8)
        position += 2
        return value.toShort()
    }

    fun readU16(): UShort = readI16().toUShort()

    fun readI32(): Int {
        val value =
            (bytes[position].toInt() and 0xff) or
                ((bytes[position + 1].toInt() and 0xff) shl 8) or
                ((bytes[position + 2].toInt() and 0xff) shl 16) or
                ((bytes[position + 3].toInt() and 0xff) shl 24)
        position += 4
        return value
    }

    fun readU32(): UInt = readI32().toUInt()

    fun readI64(): Long {
        val low = readI32().toLong() and 0xffffffffL
        val high = readI32().toLong() and 0xffffffffL
        return low or (high shl 32)
    }

    fun readU64(): ULong = readI64().toULong()

    fun readF32(): Float = java.lang.Float.intBitsToFloat(readI32())

    fun readF64(): Double = java.lang.Double.longBitsToDouble(readI64())

    fun readOptionalBool(): Boolean? = readOptional { it.readBool() }

    fun readOptionalI8(): Byte? = readOptional { it.readI8() }

    fun readOptionalU8(): UByte? = readOptional { it.readU8() }

    fun readOptionalI16(): Short? = readOptional { it.readI16() }

    fun readOptionalU16(): UShort? = readOptional { it.readU16() }

    fun readOptionalI32(): Int? = readOptional { it.readI32() }

    fun readOptionalU32(): UInt? = readOptional { it.readU32() }

    fun readOptionalI64(): Long? = readOptional { it.readI64() }

    fun readOptionalU64(): ULong? = readOptional { it.readU64() }

    fun readOptionalF32(): Float? = readOptional { it.readF32() }

    fun readOptionalF64(): Double? = readOptional { it.readF64() }

    fun readString(): String {
        val length = readU32().toInt()
        val value = String(bytes, position, length, Charsets.UTF_8)
        position += length
        return value
    }

    fun readBytes(): ByteArray {
        val length = readU32().toInt()
        val value = bytes.copyOfRange(position, position + length)
        position += length
        return value
    }

    fun readBooleanArray(): BooleanArray {
        val length = readU32().toInt()
        return BooleanArray(length) { readBool() }
    }

    fun readByteArray(): ByteArray = readBytes()

    fun readShortArray(): ShortArray {
        val length = readU32().toInt()
        val byteCount = length * 2
        val values = ShortArray(length)
        java.nio.ByteBuffer
            .wrap(bytes, position, byteCount)
            .order(java.nio.ByteOrder.LITTLE_ENDIAN)
            .asShortBuffer()
            .get(values)
        position += byteCount
        return values
    }

    fun readUShortArray(): UShortArray =
        readShortArray().toUShortArray()

    fun readIntArray(): IntArray {
        val length = readU32().toInt()
        val byteCount = length * 4
        val values = IntArray(length)
        java.nio.ByteBuffer
            .wrap(bytes, position, byteCount)
            .order(java.nio.ByteOrder.LITTLE_ENDIAN)
            .asIntBuffer()
            .get(values)
        position += byteCount
        return values
    }

    fun readUIntArray(): UIntArray =
        readIntArray().toUIntArray()

    fun readLongArray(): LongArray {
        val length = readU32().toInt()
        val byteCount = length * 8
        val values = LongArray(length)
        java.nio.ByteBuffer
            .wrap(bytes, position, byteCount)
            .order(java.nio.ByteOrder.LITTLE_ENDIAN)
            .asLongBuffer()
            .get(values)
        position += byteCount
        return values
    }

    fun readULongArray(): ULongArray =
        readLongArray().toULongArray()

    fun readFloatArray(): FloatArray {
        val length = readU32().toInt()
        val byteCount = length * 4
        val values = FloatArray(length)
        java.nio.ByteBuffer
            .wrap(bytes, position, byteCount)
            .order(java.nio.ByteOrder.LITTLE_ENDIAN)
            .asFloatBuffer()
            .get(values)
        position += byteCount
        return values
    }

    fun readDoubleArray(): DoubleArray {
        val length = readU32().toInt()
        val byteCount = length * 8
        val values = DoubleArray(length)
        java.nio.ByteBuffer
            .wrap(bytes, position, byteCount)
            .order(java.nio.ByteOrder.LITTLE_ENDIAN)
            .asDoubleBuffer()
            .get(values)
        position += byteCount
        return values
    }

    fun <T> readOptionalValue(read: (WireReader) -> T): T? = readOptional(read)

    fun <T> readSequence(read: (WireReader) -> T): List<T> {
        val length = readU32().toInt()
        return List(length) { read(this) }
    }

    fun <K, V> readMap(readKey: (WireReader) -> K, readValue: (WireReader) -> V): Map<K, V> {
        val length = readU32().toInt()
        val values = LinkedHashMap<K, V>(length)
        repeat(length) {
            val key = readKey(this)
            if (values.containsKey(key)) {
                throw IllegalArgumentException("duplicate map key")
            }
            values[key] = readValue(this)
        }
        return values
    }

    private inline fun <T> readOptional(read: (WireReader) -> T): T? {
        return when (readU8()) {
            0.toUByte() -> null
            1.toUByte() -> read(this)
            else -> throw IllegalArgumentException("invalid optional wire tag")
        }
    }
}

internal class WireWriter(initialCapacity: Int) {
    private var buffer = java.nio.ByteBuffer
        .allocateDirect(initialCapacity)
        .order(java.nio.ByteOrder.LITTLE_ENDIAN)
    private var position = 0

    fun reset(requiredCapacity: Int) {
        if (buffer.capacity() < requiredCapacity) {
            buffer = java.nio.ByteBuffer
                .allocateDirect(requiredCapacity)
                .order(java.nio.ByteOrder.LITTLE_ENDIAN)
        }
        position = 0
    }

    fun toByteArray(): ByteArray {
        val bytes = ByteArray(position)
        val view = buffer.duplicate()
        view.position(0)
        view.get(bytes, 0, position)
        return bytes
    }

    fun directBuffer(): java.nio.ByteBuffer = buffer

    fun size(): Int = position

    fun writeBool(value: Boolean) {
        ensureCapacity(1)
        buffer.put(position, if (value) 1.toByte() else 0.toByte())
        position += 1
    }

    fun writeI8(value: Byte) {
        ensureCapacity(1)
        buffer.put(position, value)
        position += 1
    }

    fun writeU8(value: UByte) {
        writeI8(value.toByte())
    }

    fun writeI16(value: Short) {
        ensureCapacity(2)
        buffer.putShort(position, value)
        position += 2
    }

    fun writeU16(value: UShort) {
        writeI16(value.toShort())
    }

    fun writeI32(value: Int) {
        ensureCapacity(4)
        buffer.putInt(position, value)
        position += 4
    }

    fun writeU32(value: UInt) {
        writeI32(value.toInt())
    }

    fun writeI64(value: Long) {
        ensureCapacity(8)
        buffer.putLong(position, value)
        position += 8
    }

    fun writeU64(value: ULong) {
        writeI64(value.toLong())
    }

    fun writeF32(value: Float) {
        writeI32(java.lang.Float.floatToRawIntBits(value))
    }

    fun writeF64(value: Double) {
        writeI64(java.lang.Double.doubleToRawLongBits(value))
    }

    fun writeOptionalBool(value: Boolean?) = writeOptional(value) { writer, present ->
        writer.writeBool(present)
    }

    fun writeOptionalI8(value: Byte?) = writeOptional(value) { writer, present ->
        writer.writeI8(present)
    }

    fun writeOptionalU8(value: UByte?) = writeOptional(value) { writer, present ->
        writer.writeU8(present)
    }

    fun writeOptionalI16(value: Short?) = writeOptional(value) { writer, present ->
        writer.writeI16(present)
    }

    fun writeOptionalU16(value: UShort?) = writeOptional(value) { writer, present ->
        writer.writeU16(present)
    }

    fun writeOptionalI32(value: Int?) = writeOptional(value) { writer, present ->
        writer.writeI32(present)
    }

    fun writeOptionalU32(value: UInt?) = writeOptional(value) { writer, present ->
        writer.writeU32(present)
    }

    fun writeOptionalI64(value: Long?) = writeOptional(value) { writer, present ->
        writer.writeI64(present)
    }

    fun writeOptionalU64(value: ULong?) = writeOptional(value) { writer, present ->
        writer.writeU64(present)
    }

    fun writeOptionalF32(value: Float?) = writeOptional(value) { writer, present ->
        writer.writeF32(present)
    }

    fun writeOptionalF64(value: Double?) = writeOptional(value) { writer, present ->
        writer.writeF64(present)
    }

    fun writeString(value: String) {
        val bytes = value.toByteArray(Charsets.UTF_8)
        writeU32(bytes.size.toUInt())
        writeBytesRaw(bytes)
    }

    fun writeBytes(value: ByteArray) {
        writeU32(value.size.toUInt())
        writeBytesRaw(value)
    }

    fun pad(count: Int): WireWriter {
        repeat(count) { writeI8(0) }
        return this
    }

    fun writeBooleanArray(values: BooleanArray) {
        writeU32(values.size.toUInt())
        values.forEach { writeBool(it) }
    }

    fun writeByteArray(values: ByteArray) = writeBytes(values)

    fun writeShortArray(values: ShortArray) {
        writeU32(values.size.toUInt())
        val byteCount = values.size * 2
        ensureCapacity(byteCount)
        val view = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        view.position(position)
        view.asShortBuffer().put(values)
        position += byteCount
    }

    fun writeUShortArray(values: UShortArray) =
        writeShortArray(values.asShortArray())

    fun writeIntArray(values: IntArray) {
        writeU32(values.size.toUInt())
        val byteCount = values.size * 4
        ensureCapacity(byteCount)
        val view = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        view.position(position)
        view.asIntBuffer().put(values)
        position += byteCount
    }

    fun writeUIntArray(values: UIntArray) =
        writeIntArray(values.asIntArray())

    fun writeLongArray(values: LongArray) {
        writeU32(values.size.toUInt())
        val byteCount = values.size * 8
        ensureCapacity(byteCount)
        val view = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        view.position(position)
        view.asLongBuffer().put(values)
        position += byteCount
    }

    fun writeULongArray(values: ULongArray) =
        writeLongArray(values.asLongArray())

    fun writeFloatArray(values: FloatArray) {
        writeU32(values.size.toUInt())
        val byteCount = values.size * 4
        ensureCapacity(byteCount)
        val view = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        view.position(position)
        view.asFloatBuffer().put(values)
        position += byteCount
    }

    fun writeDoubleArray(values: DoubleArray) {
        writeU32(values.size.toUInt())
        val byteCount = values.size * 8
        ensureCapacity(byteCount)
        val view = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        view.position(position)
        view.asDoubleBuffer().put(values)
        position += byteCount
    }

    fun <T> writeOptionalValue(value: T?, write: (WireWriter, T) -> Unit) {
        writeOptional(value, write)
    }

    fun <T> writeSequence(value: Iterable<T>, count: Int, write: (WireWriter, T) -> Unit) {
        writeU32(count.toUInt())
        value.forEach { item -> write(this, item) }
    }

    fun <K, V> writeMap(
        value: Map<K, V>,
        writeKey: (WireWriter, K) -> Unit,
        writeValue: (WireWriter, V) -> Unit,
    ) {
        writeU32(value.size.toUInt())
        value.entries.forEach { entry ->
            writeKey(this, entry.key)
            writeValue(this, entry.value)
        }
    }

    private fun writeBytesRaw(bytes: ByteArray) {
        ensureCapacity(bytes.size)
        val view = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        view.position(position)
        view.put(bytes)
        position += bytes.size
    }

    private fun ensureCapacity(needed: Int) {
        val required = position + needed
        if (required <= buffer.capacity()) {
            return
        }
        val nextCapacity = maxOf(buffer.capacity() * 2, required)
        val next = java.nio.ByteBuffer
            .allocateDirect(nextCapacity)
            .order(java.nio.ByteOrder.LITTLE_ENDIAN)
        val source = buffer.duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN)
        source.limit(position)
        source.position(0)
        next.put(source)
        buffer = next
    }

    private inline fun <T> writeOptional(value: T?, write: (WireWriter, T) -> Unit) {
        if (value == null) {
            writeU8(0.toUByte())
            return
        }
        writeU8(1.toUByte())
        write(this, value)
    }
}

private const val MAX_CACHED_WIRE_WRITER_BYTES: Int = 1024 * 1024

private class WireWriterPoolState(private val cacheSize: Int = 4) {
    private val cachedWriters: Array<WireWriter?> = arrayOfNulls(cacheSize)
    private var depth = 0

    fun acquire(requiredCapacity: Int): BorrowedWireWriter {
        val slot = depth
        depth = slot + 1
        val shouldCache = requiredCapacity <= MAX_CACHED_WIRE_WRITER_BYTES && slot < cacheSize
        val writer = if (shouldCache) {
            cachedWriters[slot] ?: WireWriter(requiredCapacity).also { cachedWriters[slot] = it }
        } else {
            WireWriter(requiredCapacity)
        }

        writer.reset(requiredCapacity)
        return BorrowedWireWriter(this, writer)
    }

    fun release() {
        depth -= 1
    }
}

private class BorrowedWireWriter(
    private val state: WireWriterPoolState,
    val writer: WireWriter,
) : AutoCloseable {
    fun bytes(): ByteArray = writer.toByteArray()

    fun directBuffer(): java.nio.ByteBuffer = writer.directBuffer()

    fun size(): Int = writer.size()

    override fun close() {
        state.release()
    }
}

private object WireWriterPool {
    private val state: ThreadLocal<WireWriterPoolState> =
        ThreadLocal.withInitial { WireWriterPoolState() }

    fun acquire(requiredCapacity: Int): BorrowedWireWriter {
        val poolState = state.get() ?: WireWriterPoolState().also { state.set(it) }
        return poolState.acquire(requiredCapacity)
    }
}

private inline fun <K, V> Map<K, V>.wireSize(
    keySize: (K) -> Int,
    valueSize: (V) -> Int,
): Int = 4 + entries.sumOf { entry -> keySize(entry.key) + valueSize(entry.value) }

@Suppress("FunctionName")
private object Native {
    fun ensureInitialized() {}
    init {
        val androidLibrary = "reseam-sdk-native"
        val desktopPreferredLibrary = "reseam_sdk_native_jni"
        val desktopFallbackLibrary = "reseam_sdk_native"
        val vmName = System.getProperty("java.vm.name").orEmpty()
        val isAndroidRuntime =
            vmName.contains("dalvik", ignoreCase = true) ||
            vmName.contains("art", ignoreCase = true)
        if (isAndroidRuntime) {
            System.loadLibrary(androidLibrary)
        } else {
            loadDesktopLibraries(desktopPreferredLibrary, desktopFallbackLibrary)
        }
    }

    @Volatile
    private var bundledLibraryDirectory: java.io.File? = null

    private fun loadDesktopLibraries(preferredLibrary: String, fallbackLibrary: String) {
        var preferredFailure = tryLoadDesktopLibrary(preferredLibrary)
        if (preferredFailure == null) {
            return
        }

        if (tryLoadOptionalDesktopLibrary(fallbackLibrary)) {
            preferredFailure = tryLoadDesktopLibrary(preferredLibrary)
            if (preferredFailure == null) {
                return
            }
        }

        throw preferredFailure
    }

    private fun tryLoadDesktopLibrary(libraryName: String): UnsatisfiedLinkError? {
        try {
            if (loadBundledLibraryIfPresent(libraryName) || loadExternalLibraryIfPresent(libraryName)) {
                return null
            }
            return UnsatisfiedLinkError("Could not load native library '$libraryName'")
        } catch (error: UnsatisfiedLinkError) {
            return error
        }
    }

    private fun tryLoadOptionalDesktopLibrary(libraryName: String): Boolean {
        return try {
            loadBundledLibraryIfPresent(libraryName) || loadExternalLibraryIfPresent(libraryName)
        } catch (_: UnsatisfiedLinkError) {
            false
        }
    }

    private fun loadExternalLibraryIfPresent(libraryName: String): Boolean {
        return try {
            System.loadLibrary(libraryName)
            true
        } catch (_: UnsatisfiedLinkError) {
            false
        }
    }

    private fun loadBundledLibraryIfPresent(libraryName: String): Boolean {
        val mappedName = System.mapLibraryName(libraryName)
        for (resourcePath in bundledLibraryResourceCandidates(mappedName)) {
            Native::class.java.getResourceAsStream(resourcePath)?.use { input ->
                val extracted = extractBundledLibrary(resourcePath, input)
                System.load(extracted.absolutePath)
                return true
            }
        }
        return false
    }

    private fun extractBundledLibrary(
        resourcePath: String,
        input: java.io.InputStream,
    ): java.io.File {
        val fileName = resourcePath.substringAfterLast('/')
        val extracted = java.io.File(bundledLibraryDirectory(), fileName)
        if (!extracted.isFile) {
            java.io.FileOutputStream(extracted).use { output ->
                input.copyTo(output)
            }
            extracted.deleteOnExit()
        }
        return extracted
    }

    private fun bundledLibraryDirectory(): java.io.File {
        bundledLibraryDirectory?.let { return it }
        synchronized(this) {
            bundledLibraryDirectory?.let { return it }
            val created = java.io.File.createTempFile("boltffi-native-", "")
            if (!created.delete() || !created.mkdir()) {
                throw java.io.IOException("failed to create temp directory for bundled native extraction")
            }
            created.deleteOnExit()
            bundledLibraryDirectory = created
            return created
        }
    }

    private fun bundledLibraryResourceCandidates(mappedName: String): List<String> {
        val candidates = mutableListOf<String>()
        for (directory in desktopNativeDirectories()) {
            candidates += "/$directory/$mappedName"
            candidates += "/native/$directory/$mappedName"
        }
        candidates += "/$mappedName"
        return candidates
    }

    private fun desktopNativeDirectories(): List<String> {
        val osName = System.getProperty("os.name").orEmpty().lowercase()
        val osArch = System.getProperty("os.arch").orEmpty().lowercase()
        return when {
            (osName.contains("mac") || osName.contains("darwin")) &&
                (osArch == "aarch64" || osArch == "arm64") ->
                listOf("darwin-arm64", "darwin-aarch64")
            (osName.contains("mac") || osName.contains("darwin")) &&
                (osArch == "x86_64" || osArch == "amd64") ->
                listOf("darwin-x86_64", "darwin-x86-64")
            (osName.contains("linux")) &&
                (osArch == "x86_64" || osArch == "amd64") ->
                listOf("linux-x86_64", "linux-x86-64")
            (osName.contains("linux")) &&
                (osArch == "aarch64" || osArch == "arm64") ->
                listOf("linux-aarch64", "linux-arm64")
            (osName.contains("windows")) &&
                (osArch == "x86_64" || osArch == "amd64") ->
                listOf("windows-x86_64", "windows-x86-64", "win32-x86_64")
            (osName.contains("windows")) &&
                (osArch == "aarch64" || osArch == "arm64") ->
                listOf("windows-aarch64", "windows-arm64", "win32-arm64")
            else -> emptyList()
        }
    }
    @JvmStatic external fun boltffi_release_class_reseam_sdk_native_inspection_prepared_inspection(handle: Long): Unit
    @JvmStatic external fun boltffi_init_class_reseam_sdk_native_inspection_prepared_inspection_new(request: java.nio.ByteBuffer, __boltffi_request_len: Int): Long
    @JvmStatic external fun boltffi_method_class_reseam_sdk_native_inspection_prepared_inspection_metadata(`receiver`: Long): ByteArray?
    @JvmStatic external fun boltffi_method_class_reseam_sdk_native_inspection_prepared_inspection_patch(`receiver`: Long, request: java.nio.ByteBuffer, __boltffi_request_len: Int, on_event: Long): ByteArray?
    @JvmStatic external fun boltffi_release_class_reseam_sdk_native_inspection_apk_inspection(handle: Long): Unit
    @JvmStatic external fun boltffi_init_class_reseam_sdk_native_inspection_apk_inspection_new(apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, split_paths: java.nio.ByteBuffer, __boltffi_split_paths_len: Int): Long
    @JvmStatic external fun boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_metadata(`receiver`: Long): ByteArray?
    @JvmStatic external fun boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_base_path(`receiver`: Long): ByteArray?
    @JvmStatic external fun boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_split_paths(`receiver`: Long): ByteArray?
    @JvmStatic external fun boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_application_icon(`receiver`: Long): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_abi_named(name: java.nio.ByteBuffer, __boltffi_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_abi_name(abi: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_dex_metadata(apk_path: java.nio.ByteBuffer, __boltffi_apk_path_len: Int, sdk: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_write_split_archive(apk_paths: java.nio.ByteBuffer, __boltffi_apk_paths_len: Int, destination: java.nio.ByteBuffer, __boltffi_destination_len: Int): Unit
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_mount_query_script(package_name: java.nio.ByteBuffer, __boltffi_package_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_installed_app(output: java.nio.ByteBuffer, __boltffi_output_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_mount_script(request: java.nio.ByteBuffer, __boltffi_request_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_is_mounted(output: java.nio.ByteBuffer, __boltffi_output_len: Int): Boolean
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_unmount_script(package_name: java.nio.ByteBuffer, __boltffi_package_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_mount_status_script(package_name: java.nio.ByteBuffer, __boltffi_package_name_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_original_apk_script(package_name: java.nio.ByteBuffer, __boltffi_package_name_len: Int, `file`: java.nio.ByteBuffer, __boltffi_file_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_device_install_script(package_name: java.nio.ByteBuffer, __boltffi_package_name_len: Int, files: java.nio.ByteBuffer, __boltffi_files_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_inspection_inspect(request: java.nio.ByteBuffer, __boltffi_request_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_inspection_patch_text(spec: java.nio.ByteBuffer, __boltffi_spec_len: Int, locales: java.nio.ByteBuffer, __boltffi_locales_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_inspection_patch(request: java.nio.ByteBuffer, __boltffi_request_len: Int, on_event: Long): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_selection_plan(request: java.nio.ByteBuffer, __boltffi_request_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_selection_changes(request: java.nio.ByteBuffer, __boltffi_request_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_selection_versions(request: java.nio.ByteBuffer, __boltffi_request_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_selection_compare_app_versions(a: java.nio.ByteBuffer, __boltffi_a_len: Int, b: java.nio.ByteBuffer, __boltffi_b_len: Int): Int
    @JvmStatic external fun boltffi_function_reseam_sdk_native_selection_parse_option(option: java.nio.ByteBuffer, __boltffi_option_len: Int, text: java.nio.ByteBuffer, __boltffi_text_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_selection_option_text(value: java.nio.ByteBuffer, __boltffi_value_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_signing_import_pkcs12(keystore: java.nio.ByteBuffer, __boltffi_keystore_len: Int, password: java.nio.ByteBuffer, __boltffi_password_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_signing_export_pkcs12(material: java.nio.ByteBuffer, __boltffi_material_len: Int, password: java.nio.ByteBuffer, __boltffi_password_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_signing_certificate_fingerprint(certificate: java.nio.ByteBuffer, __boltffi_certificate_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_encode_selection(selection: java.nio.ByteBuffer, __boltffi_selection_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_decode_selection(json: java.nio.ByteBuffer, __boltffi_json_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_encode_build_record(record: java.nio.ByteBuffer, __boltffi_record_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_decode_build_record(json: java.nio.ByteBuffer, __boltffi_json_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_decode_release_index(json: java.nio.ByteBuffer, __boltffi_json_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_latest_release(index: java.nio.ByteBuffer, __boltffi_index_len: Int, channel: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_encode_patch_metadata(patches: java.nio.ByteBuffer, __boltffi_patches_len: Int): ByteArray?
    @JvmStatic external fun boltffi_function_reseam_sdk_native_storage_decode_patch_metadata(json: java.nio.ByteBuffer, __boltffi_json_len: Int): ByteArray?
}

fun interface ClosureRunEvent {
    fun invoke(arg0: RunEvent)
}

private object ClosureReseam_modelOutcomeRunEventCallbacks {
    private val map = java.util.concurrent.ConcurrentHashMap<Long, ClosureRunEvent>()
    private val counter = java.util.concurrent.atomic.AtomicLong(1L)

    fun insert(value: ClosureRunEvent): Long {
        val handle = counter.getAndAdd(2L)
        map[handle] = value
        return handle
    }

    @JvmStatic
    fun free(handle: Long) {
        map.remove(handle)
    }

    @JvmStatic
    fun call(handle: Long, arg0: ByteArray) {
        val impl = map[handle] ?: error("ClosureReseam_modelOutcomeRunEventCallbacks: invalid handle $handle")
        val __boltffi_arg0_reader = WireReader(arg0)
        val __boltffi_arg0_value = RunEvent.fromReader(__boltffi_arg0_reader)
        impl.invoke(__boltffi_arg0_value)
    }
}


data class CompatiblePackage(
    val `package`: String,
    /**
     * Accepted version names. With `version_codes` also empty, every version.
     */
    val versions: List<String>,
    /**
     * Accepted version codes; an APK matches when its name or its code is listed.
     */
    val versionCodes: IntArray
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.`package`) + 4 + this.versions.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + this.versionCodes.size * 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.`package`)
        writer.writeSequence(this.versions, this.versions.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeIntArray(this.versionCodes)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): CompatiblePackage {
            return CompatiblePackage(
                reader.readString(),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readIntArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CompatiblePackage {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A typed failure: the problem category and full diagnostic error chain.
 */
data class SdkError(
    val problem: Problem,
    override val message: String
) : Exception(message) {
    internal fun wireSize(): Int {
        return this.problem.wireSize() + 4 + Utf8Codec.maxBytes(this.message)
    }

    internal fun writeTo(writer: WireWriter) {
        this.problem.writeTo(writer)
        writer.writeString(this.message)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): SdkError {
            return SdkError(
                Problem.fromReader(reader),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): SdkError {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * What an app declares itself as in its manifest. It is known before the
 * APK is, from a store listing, an installed app, or an earlier build, which
 * is enough to check patches against.
 */
data class AppIdentity(
    /**
     * Absent when the manifest names no package; only universal patches
     * apply to such an app.
     */
    val packageName: String? = null,
    val versionName: String? = null,
    val versionCode: Int? = null
) {
    internal fun wireSize(): Int {
        return 1 + (this.packageName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.versionName?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.versionCode?.let { __boltffi_value_0 -> 4 } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.packageName, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.versionName, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.versionCode, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): AppIdentity {
            return AppIdentity(
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readI32() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): AppIdentity {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class ApkMetadata(
    val applicationLabel: String? = null,
    val identity: AppIdentity,
    /**
     * The container format the input came from, when it was an APKM, XAPK or
     * APKS file.
     */
    val bundleKind: ContainerFormat? = null,
    val dexFiles: ULong,
    val componentCount: ULong,
    val splitNames: List<String>,
    val classCount: ULong,
    val methodCount: ULong
) {
    internal fun wireSize(): Int {
        return 1 + (this.applicationLabel?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + this.identity.wireSize() + 1 + (this.bundleKind?.let { __boltffi_value_0 -> 4 } ?: 0) + 8 + 8 + 4 + this.splitNames.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 8 + 8
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.applicationLabel, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        this.identity.writeTo(writer)
        writer.writeOptionalValue(this.bundleKind, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0.value) })
        writer.writeU64(this.dexFiles)
        writer.writeU64(this.componentCount)
        writer.writeSequence(this.splitNames, this.splitNames.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeU64(this.classCount)
        writer.writeU64(this.methodCount)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): ApkMetadata {
            return ApkMetadata(
                reader.readOptionalValue({ reader -> reader.readString() }),
                AppIdentity.fromReader(reader),
                reader.readOptionalValue({ reader -> ContainerFormat.fromValue(reader.readI32()) }),
                reader.readU64(),
                reader.readU64(),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readU64(),
                reader.readU64()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ApkMetadata {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class BundleMetadata(
    val fileName: String,
    val name: String,
    val author: String,
    val description: String,
    /**
     * Empty when the manifest names none.
     */
    val license: String,
    val files: List<String>,
    val publicKey: String,
    /**
     * The release the bundle is; empty for a development build.
     */
    val version: String,
    val engine: String,
    /**
     * Whether the host approves this signer for execution; inspection does not require it.
     */
    val trusted: Boolean,
    /**
     * Set when the signed catalog cannot be read; its patches are then absent.
     */
    val problem: Problem? = null
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.fileName) + 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.author) + 4 + Utf8Codec.maxBytes(this.description) + 4 + Utf8Codec.maxBytes(this.license) + 4 + this.files.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + Utf8Codec.maxBytes(this.publicKey) + 4 + Utf8Codec.maxBytes(this.version) + 4 + Utf8Codec.maxBytes(this.engine) + 1 + 1 + (this.problem?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.fileName)
        writer.writeString(this.name)
        writer.writeString(this.author)
        writer.writeString(this.description)
        writer.writeString(this.license)
        writer.writeSequence(this.files, this.files.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeString(this.publicKey)
        writer.writeString(this.version)
        writer.writeString(this.engine)
        writer.writeBool(this.trusted)
        writer.writeOptionalValue(this.problem, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): BundleMetadata {
            return BundleMetadata(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readBool(),
                reader.readOptionalValue({ reader -> Problem.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): BundleMetadata {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PatchMetadata(
    val spec: PatchSpec,
    val incompatibility: Incompatibility? = null,
    /**
     * The presets that select this patch for the inspected APK.
     */
    val presets: List<PatchPreset>,
    /**
     * Hex hash of the bundle files the patch's module and the modules it uses are
     * built into. A patch keeps it across bundle releases that rebuild none of them.
     */
    val fingerprint: String
) {
    internal fun wireSize(): Int {
        return this.spec.wireSize() + 1 + (this.incompatibility?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 4 + this.presets.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4; __boltffi_size } + 4 + Utf8Codec.maxBytes(this.fingerprint)
    }

    internal fun writeTo(writer: WireWriter) {
        this.spec.writeTo(writer)
        writer.writeOptionalValue(this.incompatibility, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.presets, this.presets.size, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0.value) })
        writer.writeString(this.fingerprint)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchMetadata {
            return PatchMetadata(
                PatchSpec.fromReader(reader),
                reader.readOptionalValue({ reader -> Incompatibility.fromReader(reader) }),
                reader.readSequence({ reader -> PatchPreset.fromValue(reader.readI32()) }),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchMetadata {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class InspectRequest(
    val apkPath: String? = null,
    val splitPaths: List<String>,
    val bundlePaths: List<String>,
    /**
     * The ABIs of the device the APK is for, most preferred first; inspection
     * then sees the splits that device installs. Empty inspects every split.
     */
    val deviceAbis: List<Abi>,
    /**
     * Marks approved signers in the response without gating catalog inspection.
     */
    val trust: Trust
) {
    internal fun wireSize(): Int {
        return 1 + (this.apkPath?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 4 + this.splitPaths.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + this.bundlePaths.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + this.deviceAbis.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4; __boltffi_size } + this.trust.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.apkPath, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.splitPaths, this.splitPaths.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.bundlePaths, this.bundlePaths.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.deviceAbis, this.deviceAbis.size, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0.value) })
        this.trust.writeTo(writer)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): InspectRequest {
            return InspectRequest(
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readSequence({ reader -> Abi.fromValue(reader.readI32()) }),
                Trust.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InspectRequest {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Patches come from signed catalogs without loading code or requiring trust.
 * Problems with unreadable bundles are reported in `bundles`.
 */
data class InspectResponse(
    val apk: ApkMetadata? = null,
    val bundles: List<BundleMetadata>,
    val patches: List<PatchMetadata>
) {
    internal fun wireSize(): Int {
        return 1 + (this.apk?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 4 + this.bundles.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.apk, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.bundles, this.bundles.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): InspectResponse {
            return InspectResponse(
                reader.readOptionalValue({ reader -> ApkMetadata.fromReader(reader) }),
                reader.readSequence({ reader -> BundleMetadata.fromReader(reader) }),
                reader.readSequence({ reader -> PatchMetadata.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InspectResponse {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class LogEntry(
    val level: LogLevel,
    val patch: PatchRef,
    val message: String
) {
    internal fun wireSize(): Int {
        return 4 + this.patch.wireSize() + 4 + Utf8Codec.maxBytes(this.message)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeI32(this.level.value)
        this.patch.writeTo(writer)
        writer.writeString(this.message)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): LogEntry {
            return LogEntry(
                LogLevel.fromValue(reader.readI32()),
                PatchRef.fromReader(reader),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): LogEntry {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class MaterializationStats(
    val totalClasses: ULong,
    val resolvedClasses: ULong,
    val methods: ULong,
    val instructions: ULong
) {
    internal fun wireSize(): Int {
        return 32
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU64(totalClasses)
        writer.writeU64(resolvedClasses)
        writer.writeU64(methods)
        writer.writeU64(instructions)
    }
    internal fun toByteArray(): ByteArray {
        val buffer = java.nio.ByteBuffer
            .allocate(STRUCT_SIZE)
            .order(java.nio.ByteOrder.nativeOrder())
        writeTo(buffer, 0)
        return buffer.array()
    }

    internal fun toDirectBuffer(): java.nio.ByteBuffer {
        val buffer = java.nio.ByteBuffer
            .allocateDirect(STRUCT_SIZE)
            .order(java.nio.ByteOrder.nativeOrder())
        writeTo(buffer, 0)
        return buffer
    }

    internal fun writeTo(buffer: java.nio.ByteBuffer, offset: Int) {
        buffer.putLong(offset, totalClasses.toLong())
        buffer.putLong(offset + 8, resolvedClasses.toLong())
        buffer.putLong(offset + 16, methods.toLong())
        buffer.putLong(offset + 24, instructions.toLong())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 32
        internal fun fromReader(reader: WireReader): MaterializationStats {
            return MaterializationStats(
                reader.readU64(),
                reader.readU64(),
                reader.readU64(),
                reader.readU64()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MaterializationStats {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): MaterializationStats {
            return MaterializationStats(
                buffer.getLong(offset).toULong(),
                buffer.getLong(offset + 8).toULong(),
                buffer.getLong(offset + 16).toULong(),
                buffer.getLong(offset + 24).toULong()
            )
        }
    }
}


/**
 * Full native heap attribution for a container, so RSS can be split into its
 * contributors rather than guessed at. All figures are lower bounds (they
 * exclude `Vec` capacity slack and allocator overhead).
 */
data class MemoryBreakdown(
    val rawBufferBytes: ULong,
    val stringPoolBytes: ULong,
    val stringCount: ULong,
    val idTableBytes: ULong,
    val classDefBytes: ULong,
    /**
     * Heap held by the materialized class data, methods and instructions.
     */
    val materializedIrBytes: ULong,
    val materialized: MaterializationStats
) {
    internal fun wireSize(): Int {
        return 8 + 8 + 8 + 8 + 8 + 8 + this.materialized.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU64(this.rawBufferBytes)
        writer.writeU64(this.stringPoolBytes)
        writer.writeU64(this.stringCount)
        writer.writeU64(this.idTableBytes)
        writer.writeU64(this.classDefBytes)
        writer.writeU64(this.materializedIrBytes)
        this.materialized.writeTo(writer)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): MemoryBreakdown {
            return MemoryBreakdown(
                reader.readU64(),
                reader.readU64(),
                reader.readU64(),
                reader.readU64(),
                reader.readU64(),
                reader.readU64(),
                MaterializationStats.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MemoryBreakdown {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Java-heap usage in bytes of the in-process patch JVM. Part of this process's RSS, so
 * it must be subtracted to attribute memory to the native side.
 */
data class JvmHeapStats(
    val used: ULong,
    val committed: ULong,
    val max: ULong
) {
    internal fun wireSize(): Int {
        return 24
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU64(used)
        writer.writeU64(committed)
        writer.writeU64(max)
    }
    internal fun toByteArray(): ByteArray {
        val buffer = java.nio.ByteBuffer
            .allocate(STRUCT_SIZE)
            .order(java.nio.ByteOrder.nativeOrder())
        writeTo(buffer, 0)
        return buffer.array()
    }

    internal fun toDirectBuffer(): java.nio.ByteBuffer {
        val buffer = java.nio.ByteBuffer
            .allocateDirect(STRUCT_SIZE)
            .order(java.nio.ByteOrder.nativeOrder())
        writeTo(buffer, 0)
        return buffer
    }

    internal fun writeTo(buffer: java.nio.ByteBuffer, offset: Int) {
        buffer.putLong(offset, used.toLong())
        buffer.putLong(offset + 8, committed.toLong())
        buffer.putLong(offset + 16, max.toLong())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 24
        internal fun fromReader(reader: WireReader): JvmHeapStats {
            return JvmHeapStats(
                reader.readU64(),
                reader.readU64(),
                reader.readU64()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): JvmHeapStats {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): JvmHeapStats {
            return JvmHeapStats(
                buffer.getLong(offset).toULong(),
                buffer.getLong(offset + 8).toULong(),
                buffer.getLong(offset + 16).toULong()
            )
        }
    }
}


data class PatchPhaseMetrics(
    val phase: PatchPhase,
    val durationMs: ULong,
    val rssBytes: ULong?,
    val peakRssBytes: ULong?
) {
    internal fun wireSize(): Int {
        return 4 + 8 + 1 + (this.rssBytes?.let { __boltffi_value_0 -> 8 } ?: 0) + 1 + (this.peakRssBytes?.let { __boltffi_value_0 -> 8 } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeI32(this.phase.value)
        writer.writeU64(this.durationMs)
        writer.writeOptionalValue(this.rssBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
        writer.writeOptionalValue(this.peakRssBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchPhaseMetrics {
            return PatchPhaseMetrics(
                PatchPhase.fromValue(reader.readI32()),
                reader.readU64(),
                reader.readOptionalValue({ reader -> reader.readU64() }),
                reader.readOptionalValue({ reader -> reader.readU64() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchPhaseMetrics {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Memory sampled immediately after patch application, attributing process RSS
 * to materialized DEX IR, the in-process JVM, and other allocations.
 */
data class ApplyDiagnostics(
    val rssBytes: ULong?,
    val dex: MemoryBreakdown,
    val jvm: JvmHeapStats?
) {
    internal fun wireSize(): Int {
        return 1 + (this.rssBytes?.let { __boltffi_value_0 -> 8 } ?: 0) + this.dex.wireSize() + 1 + (this.jvm?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.rssBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
        this.dex.writeTo(writer)
        writer.writeOptionalValue(this.jvm, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): ApplyDiagnostics {
            return ApplyDiagnostics(
                reader.readOptionalValue({ reader -> reader.readU64() }),
                MemoryBreakdown.fromReader(reader),
                reader.readOptionalValue({ reader -> JvmHeapStats.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ApplyDiagnostics {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PatchMetrics(
    val totalDurationMs: ULong,
    val finalRssBytes: ULong?,
    val peakRssBytes: ULong?,
    val finalRssAnonBytes: ULong?,
    val finalRssFileBytes: ULong?,
    val phases: List<PatchPhaseMetrics>,
    val applyDiagnostics: ApplyDiagnostics?
) {
    internal fun wireSize(): Int {
        return 8 + 1 + (this.finalRssBytes?.let { __boltffi_value_0 -> 8 } ?: 0) + 1 + (this.peakRssBytes?.let { __boltffi_value_0 -> 8 } ?: 0) + 1 + (this.finalRssAnonBytes?.let { __boltffi_value_0 -> 8 } ?: 0) + 1 + (this.finalRssFileBytes?.let { __boltffi_value_0 -> 8 } ?: 0) + 4 + this.phases.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1 + (this.applyDiagnostics?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU64(this.totalDurationMs)
        writer.writeOptionalValue(this.finalRssBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
        writer.writeOptionalValue(this.peakRssBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
        writer.writeOptionalValue(this.finalRssAnonBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
        writer.writeOptionalValue(this.finalRssFileBytes, { writer, __boltffi_value_0 -> writer.writeU64(__boltffi_value_0) })
        writer.writeSequence(this.phases, this.phases.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeOptionalValue(this.applyDiagnostics, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchMetrics {
            return PatchMetrics(
                reader.readU64(),
                reader.readOptionalValue({ reader -> reader.readU64() }),
                reader.readOptionalValue({ reader -> reader.readU64() }),
                reader.readOptionalValue({ reader -> reader.readU64() }),
                reader.readOptionalValue({ reader -> reader.readU64() }),
                reader.readSequence({ reader -> PatchPhaseMetrics.fromReader(reader) }),
                reader.readOptionalValue({ reader -> ApplyDiagnostics.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchMetrics {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * The installed app a mount covers, as its device reports it.
 */
data class InstalledApp(
    /**
     * The long version code the package manager reports.
     */
    val versionCode: Long,
    val versionName: String,
    /**
     * The base APK's file name in the app's folder.
     */
    val baseFile: String,
    /**
     * The splits it is installed with, by name, and the file holding each.
     */
    val splits: List<InstalledSplit>,
    /**
     * The app's `.dm` file, when it has one. ART reads it before any other
     * profile, so a mount has to cover it.
     */
    val dexMetadataFile: String? = null
) {
    internal fun wireSize(): Int {
        return 8 + 4 + Utf8Codec.maxBytes(this.versionName) + 4 + Utf8Codec.maxBytes(this.baseFile) + 4 + this.splits.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1 + (this.dexMetadataFile?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeI64(this.versionCode)
        writer.writeString(this.versionName)
        writer.writeString(this.baseFile)
        writer.writeSequence(this.splits, this.splits.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeOptionalValue(this.dexMetadataFile, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): InstalledApp {
            return InstalledApp(
                reader.readI64(),
                reader.readString(),
                reader.readString(),
                reader.readSequence({ reader -> InstalledSplit.fromReader(reader) }),
                reader.readOptionalValue({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InstalledApp {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class InstalledSplit(
    val name: String,
    /**
     * The file name in the app's folder.
     */
    val `file`: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.`file`)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.`file`)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): InstalledSplit {
            return InstalledSplit(
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InstalledSplit {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Mounting a patched build over the installed app of `package_name`.
 */
data class MountRequest(
    val packageName: String,
    /**
     * The app's name, for the root manager's module list.
     */
    val label: String,
    /**
     * The patched build's version code, which has to be the installed one.
     */
    val versionCode: Int,
    val installed: InstalledApp,
    /**
     * The patched base APK, at its path on the device.
     */
    val base: String,
    val splits: List<PatchedSplit>,
    /**
     * The patched base APK's dex metadata at its path on the device; give it
     * when the installed app has a `.dm`.
     */
    val dexMetadata: String? = null
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.packageName) + 4 + Utf8Codec.maxBytes(this.label) + 4 + this.installed.wireSize() + 4 + Utf8Codec.maxBytes(this.base) + 4 + this.splits.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1 + (this.dexMetadata?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.packageName)
        writer.writeString(this.label)
        writer.writeI32(this.versionCode)
        this.installed.writeTo(writer)
        writer.writeString(this.base)
        writer.writeSequence(this.splits, this.splits.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeOptionalValue(this.dexMetadata, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): MountRequest {
            return MountRequest(
                reader.readString(),
                reader.readString(),
                reader.readI32(),
                InstalledApp.fromReader(reader),
                reader.readString(),
                reader.readSequence({ reader -> PatchedSplit.fromReader(reader) }),
                reader.readOptionalValue({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MountRequest {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A patched split at its path on the device.
 */
data class PatchedSplit(
    val name: String,
    val path: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.path)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.path)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchedSplit {
            return PatchedSplit(
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchedSplit {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A script for a root shell (`su --mount-master -c sh`) and the mount
 * namespace it runs in.
 */
data class RootScript(
    val script: String,
    val namespace: MountNamespace
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.script) + 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.script)
        writer.writeI32(this.namespace.value)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): RootScript {
            return RootScript(
                reader.readString(),
                MountNamespace.fromValue(reader.readI32())
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RootScript {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class OptionDeclaration(
    val key: String,
    val title: String,
    val description: String,
    val optionType: OptionType,
    val defaultValue: OptionValue?,
    val validValues: List<String>?,
    val required: Boolean,
    /**
     * Values users pick by label, in the order they see them.
     */
    val presets: List<OptionPreset>,
    /**
     * Whether a value none of the [`Self::presets`] holds is accepted.
     */
    val allowsCustom: Boolean = true
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.key) + 4 + Utf8Codec.maxBytes(this.title) + 4 + Utf8Codec.maxBytes(this.description) + 4 + 1 + (this.defaultValue?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 1 + (this.validValues?.let { __boltffi_value_0 -> 4 + __boltffi_value_0.sumOf { __boltffi_value_1 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_1); __boltffi_size } } ?: 0) + 1 + 4 + this.presets.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.key)
        writer.writeString(this.title)
        writer.writeString(this.description)
        writer.writeI32(this.optionType.value)
        writer.writeOptionalValue(this.defaultValue, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeOptionalValue(this.validValues, { writer, __boltffi_value_0 -> writer.writeSequence(__boltffi_value_0, __boltffi_value_0.size, { writer, __boltffi_value_1 -> writer.writeString(__boltffi_value_1) }) })
        writer.writeBool(this.required)
        writer.writeSequence(this.presets, this.presets.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeBool(this.allowsCustom)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionDeclaration {
            return OptionDeclaration(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                OptionType.fromValue(reader.readI32()),
                reader.readOptionalValue({ reader -> OptionValue.fromReader(reader) }),
                reader.readOptionalValue({ reader -> reader.readSequence({ reader -> reader.readString() }) }),
                reader.readBool(),
                reader.readSequence({ reader -> OptionPreset.fromReader(reader) }),
                reader.readBool()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): OptionDeclaration {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class OptionPreset(
    val label: String,
    val value: OptionValue
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.label) + this.value.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.label)
        this.value.writeTo(writer)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionPreset {
            return OptionPreset(
                reader.readString(),
                OptionValue.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): OptionPreset {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PatchOutcome(
    val output: PatchArtifact,
    val results: List<PatchResult>,
    /**
     * What the build was made from; keep it to learn later whether patching
     * again would change the build.
     */
    val record: BuildRecord,
    val metrics: PatchMetrics,
    /**
     * The one ABI whose native libraries the output keeps, when the request
     * named device ABIs and the app has libraries for one of them.
     */
    val nativeAbi: Abi?
) {
    internal fun wireSize(): Int {
        return this.output.wireSize() + 4 + this.results.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + this.record.wireSize() + this.metrics.wireSize() + 1 + (this.nativeAbi?.let { __boltffi_value_0 -> 4 } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        this.output.writeTo(writer)
        writer.writeSequence(this.results, this.results.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        this.record.writeTo(writer)
        this.metrics.writeTo(writer)
        writer.writeOptionalValue(this.nativeAbi, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0.value) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchOutcome {
            return PatchOutcome(
                PatchArtifact.fromReader(reader),
                reader.readSequence({ reader -> PatchResult.fromReader(reader) }),
                BuildRecord.fromReader(reader),
                PatchMetrics.fromReader(reader),
                reader.readOptionalValue({ reader -> Abi.fromValue(reader.readI32()) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchOutcome {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PatchResult(
    val patch: PatchRef,
    /**
     * Internal patches run as dependencies and are never listed to users.
     */
    val hidden: Boolean,
    /**
     * The running patches that pulled this one in, empty when it was asked
     * for directly.
     */
    val requiredBy: List<PatchRef>,
    val status: PatchStatus,
    val logs: List<LogEntry>
) {
    internal fun wireSize(): Int {
        return this.patch.wireSize() + 1 + 4 + this.requiredBy.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + this.status.wireSize() + 4 + this.logs.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        this.patch.writeTo(writer)
        writer.writeBool(this.hidden)
        writer.writeSequence(this.requiredBy, this.requiredBy.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        this.status.writeTo(writer)
        writer.writeSequence(this.logs, this.logs.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchResult {
            return PatchResult(
                PatchRef.fromReader(reader),
                reader.readBool(),
                reader.readSequence({ reader -> PatchRef.fromReader(reader) }),
                PatchStatus.fromReader(reader),
                reader.readSequence({ reader -> LogEntry.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchResult {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A patch's identity: the bundle that declares it and its id there. It
 * serializes as its text form `<bundle>/<id>`, the form published release
 * indexes and bundle manifests store.
 */
data class PatchRef(
    val bundle: String,
    /**
     * `<package>.<property>` of the public declaration; unique within the bundle.
     */
    val id: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.bundle) + 4 + Utf8Codec.maxBytes(this.id)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.bundle)
        writer.writeString(this.id)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchRef {
            return PatchRef(
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PatchSpec(
    val bundle: String,
    /**
     * `<package>.<property>` of the public declaration; unique within the bundle.
     */
    val id: String,
    /**
     * What users see. Different patches may share a display name.
     */
    val name: String,
    /**
     * Hidden patches are dependencies of other patches: never listed to
     * users and never selected on their own.
     */
    val hidden: Boolean,
    val description: String,
    val enabledByDefault: Boolean,
    /**
     * The patches that run first.
     */
    val dependencies: List<PatchRef>,
    val compatibility: Compatibility,
    val options: List<OptionDeclaration>,
    /**
     * Replaces the APK files the engine writes, before they are signed. A mount
     * build leaves such a patch out, since it cannot tell what the files hold.
     */
    val rewritesOutput: Boolean = false,
    /**
     * The patch's text in each locale its bundle translates it to; `name`,
     * `description` and the option titles hold the source text.
     */
    val translations: List<PatchTranslation>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.bundle) + 4 + Utf8Codec.maxBytes(this.id) + 4 + Utf8Codec.maxBytes(this.name) + 1 + 4 + Utf8Codec.maxBytes(this.description) + 1 + 4 + this.dependencies.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + this.compatibility.wireSize() + 4 + this.options.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1 + 4 + this.translations.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.bundle)
        writer.writeString(this.id)
        writer.writeString(this.name)
        writer.writeBool(this.hidden)
        writer.writeString(this.description)
        writer.writeBool(this.enabledByDefault)
        writer.writeSequence(this.dependencies, this.dependencies.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        this.compatibility.writeTo(writer)
        writer.writeSequence(this.options, this.options.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeBool(this.rewritesOutput)
        writer.writeSequence(this.translations, this.translations.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchSpec {
            return PatchSpec(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readBool(),
                reader.readString(),
                reader.readBool(),
                reader.readSequence({ reader -> PatchRef.fromReader(reader) }),
                Compatibility.fromReader(reader),
                reader.readSequence({ reader -> OptionDeclaration.fromReader(reader) }),
                reader.readBool(),
                reader.readSequence({ reader -> PatchTranslation.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchSpec {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * What a run of `selection` over `patches` would do for `app`, without
 * opening the APK or loading patch code.
 */
data class PlanRequest(
    /**
     * The patches an inspection lists.
     */
    val patches: List<PatchMetadata>,
    val app: AppIdentity,
    val selection: PatchSelection,
    val installMethod: InstallMethod = InstallMethod.INSTALL
) {
    internal fun wireSize(): Int {
        return 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + this.app.wireSize() + this.selection.wireSize() + 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        this.app.writeTo(writer)
        this.selection.writeTo(writer)
        writer.writeI32(this.installMethod.value)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PlanRequest {
            return PlanRequest(
                reader.readSequence({ reader -> PatchMetadata.fromReader(reader) }),
                AppIdentity.fromReader(reader),
                PatchSelection.fromReader(reader),
                InstallMethod.fromValue(reader.readI32())
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PlanRequest {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class SelectionPlan(
    /**
     * The patches users see for the app, those that declare its package
     * and universal ones, then the hidden patches the run needs, in request
     * order.
     */
    val patches: List<PlannedPatch>,
    /**
     * Selection entries that name no patch, such as patches a later bundle
     * release removed. The plan leaves them out; a run fails on them.
     */
    val unknown: List<String>
) {
    internal fun wireSize(): Int {
        return 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 4 + this.unknown.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.unknown, this.unknown.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): SelectionPlan {
            return SelectionPlan(
                reader.readSequence({ reader -> PlannedPatch.fromReader(reader) }),
                reader.readSequence({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): SelectionPlan {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PlannedPatch(
    val patch: PatchRef,
    /**
     * Why the patch does not apply to the app.
     */
    val incompatibility: Incompatibility? = null,
    /**
     * The presets that select the patch for the app.
     */
    val presets: List<PatchPreset>,
    /**
     * The selection asks for the patch, as opposed to a patch needing it.
     */
    val selected: Boolean,
    val run: PlannedRun,
    /**
     * The selected patches that need this one, empty when it is selected.
     */
    val requiredBy: List<PatchRef>,
    /**
     * What is wrong with the option values the patch would run with.
     */
    val optionProblems: List<OptionIssue>
) {
    internal fun wireSize(): Int {
        return this.patch.wireSize() + 1 + (this.incompatibility?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 4 + this.presets.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4; __boltffi_size } + 1 + this.run.wireSize() + 4 + this.requiredBy.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 4 + this.optionProblems.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        this.patch.writeTo(writer)
        writer.writeOptionalValue(this.incompatibility, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.presets, this.presets.size, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0.value) })
        writer.writeBool(this.selected)
        this.run.writeTo(writer)
        writer.writeSequence(this.requiredBy, this.requiredBy.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.optionProblems, this.optionProblems.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PlannedPatch {
            return PlannedPatch(
                PatchRef.fromReader(reader),
                reader.readOptionalValue({ reader -> Incompatibility.fromReader(reader) }),
                reader.readSequence({ reader -> PatchPreset.fromValue(reader.readI32()) }),
                reader.readBool(),
                PlannedRun.fromReader(reader),
                reader.readSequence({ reader -> PatchRef.fromReader(reader) }),
                reader.readSequence({ reader -> OptionIssue.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PlannedPatch {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class OptionIssue(
    val key: String,
    val problem: OptionProblem
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.key) + this.problem.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.key)
        this.problem.writeTo(writer)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionIssue {
            return OptionIssue(
                reader.readString(),
                OptionProblem.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): OptionIssue {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * What a build was made from, which tells a host later whether patching the
 * same app again would change it.
 */
data class BuildRecord(
    /**
     * The app the build patched.
     */
    val app: AppIdentity,
    /**
     * The selection as the request gave it.
     */
    val selection: PatchSelection,
    val installMethod: InstallMethod,
    /**
     * Every patch the run took up, applied or not, dependencies included,
     * so a fix to one that failed counts as a change.
     */
    val patches: List<RecordedPatch>
) {
    internal fun wireSize(): Int {
        return this.app.wireSize() + this.selection.wireSize() + 4 + 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        this.app.writeTo(writer)
        this.selection.writeTo(writer)
        writer.writeI32(this.installMethod.value)
        writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): BuildRecord {
            return BuildRecord(
                AppIdentity.fromReader(reader),
                PatchSelection.fromReader(reader),
                InstallMethod.fromValue(reader.readI32()),
                reader.readSequence({ reader -> RecordedPatch.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): BuildRecord {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class RecordedPatch(
    val patch: PatchRef,
    /**
     * The patch's fingerprint when the build ran it.
     */
    val fingerprint: String
) {
    internal fun wireSize(): Int {
        return this.patch.wireSize() + 4 + Utf8Codec.maxBytes(this.fingerprint)
    }

    internal fun writeTo(writer: WireWriter) {
        this.patch.writeTo(writer)
        writer.writeString(this.fingerprint)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): RecordedPatch {
            return RecordedPatch(
                PatchRef.fromReader(reader),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RecordedPatch {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Compares a build with the patches available now.
 */
data class ChangesRequest(
    val record: BuildRecord,
    /**
     * The patches an inspection lists now.
     */
    val patches: List<PatchMetadata>
) {
    internal fun wireSize(): Int {
        return this.record.wireSize() + 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        this.record.writeTo(writer)
        writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): ChangesRequest {
            return ChangesRequest(
                BuildRecord.fromReader(reader),
                reader.readSequence({ reader -> PatchMetadata.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ChangesRequest {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A published release index: `patches.json` for a patch bundle, or
 * `manager.json` for Reseam Manager. `reseam release` writes it.
 */
data class ReleaseIndex(
    /**
     * Who publishes the releases. The key is `bundle` in every index, as the
     * patches index it was first written for named it.
     */
    val bundle: Publisher,
    /**
     * Newest first.
     */
    val releases: List<PublishedRelease>
) {
    internal fun wireSize(): Int {
        return this.bundle.wireSize() + 4 + this.releases.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        this.bundle.writeTo(writer)
        writer.writeSequence(this.releases, this.releases.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): ReleaseIndex {
            return ReleaseIndex(
                Publisher.fromReader(reader),
                reader.readSequence({ reader -> PublishedRelease.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ReleaseIndex {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class Publisher(
    val name: String,
    val author: String,
    val description: String,
    val homepage: String? = null,
    /**
     * The bundle signer in hexadecimal; absent from `manager.json`.
     */
    val publicKey: String? = null
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.author) + 4 + Utf8Codec.maxBytes(this.description) + 1 + (this.homepage?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.publicKey?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.author)
        writer.writeString(this.description)
        writer.writeOptionalValue(this.homepage, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.publicKey, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): Publisher {
            return Publisher(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Publisher {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PublishedRelease(
    val version: String,
    /**
     * RFC 3339.
     */
    val createdAt: String,
    /**
     * The release notes, in Markdown.
     */
    val description: String,
    val downloadUrl: String,
    val prerelease: Boolean,
    /**
     * The bundle's patches. Only the newest stable release and the newest
     * prerelease keep their list, so older ones and `manager.json` have none.
     */
    val patches: List<PatchSpec>? = null
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.version) + 4 + Utf8Codec.maxBytes(this.createdAt) + 4 + Utf8Codec.maxBytes(this.description) + 4 + Utf8Codec.maxBytes(this.downloadUrl) + 1 + 1 + (this.patches?.let { __boltffi_value_0 -> 4 + __boltffi_value_0.sumOf { __boltffi_value_1 -> val __boltffi_size: kotlin.Int = __boltffi_value_1.wireSize(); __boltffi_size } } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.version)
        writer.writeString(this.createdAt)
        writer.writeString(this.description)
        writer.writeString(this.downloadUrl)
        writer.writeBool(this.prerelease)
        writer.writeOptionalValue(this.patches, { writer, __boltffi_value_0 -> writer.writeSequence(__boltffi_value_0, __boltffi_value_0.size, { writer, __boltffi_value_1 -> __boltffi_value_1.writeTo(writer) }) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PublishedRelease {
            return PublishedRelease(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readBool(),
                reader.readOptionalValue({ reader -> reader.readSequence({ reader -> PatchSpec.fromReader(reader) }) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PublishedRelease {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PatchRequest(
    val apkPath: String,
    val splitPaths: List<String>,
    val bundlePaths: List<String>,
    val trust: Trust,
    val selection: PatchSelection,
    val output: PatchOutput,
    /**
     * The ABIs of the device the output is for, most preferred first, as its
     * `Build.SUPPORTED_ABIS` lists them. The output keeps only the native
     * libraries Android loads there, and leaves out the ABI splits it doesn't
     * install. Empty keeps every ABI.
     */
    val deviceAbis: List<Abi>,
    /**
     * When absent, reuse or generate a key pair next to the output.
     */
    val signing: SigningIdentity? = null,
    val dryRun: Boolean = false,
    val installMethod: InstallMethod = InstallMethod.INSTALL,
    /**
     * Writes the output without the patches that failed, and the patches that
     * need them, instead of failing the run. The run undoes a failed patch, so
     * the output is what it would have made had the patch not been selected.
     */
    val leaveOutFailed: Boolean = false,
    /**
     * Logs each place a patch changed app code when the app runs it, under the
     * tag `reseam-trace`, so a test build shows which edits ran on the device.
     */
    val trace: Boolean = false
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.apkPath) + 4 + this.splitPaths.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + this.bundlePaths.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + this.trust.wireSize() + this.selection.wireSize() + this.output.wireSize() + 4 + this.deviceAbis.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4; __boltffi_size } + 1 + (this.signing?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 1 + 4 + 1 + 1
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.apkPath)
        writer.writeSequence(this.splitPaths, this.splitPaths.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.bundlePaths, this.bundlePaths.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        this.trust.writeTo(writer)
        this.selection.writeTo(writer)
        this.output.writeTo(writer)
        writer.writeSequence(this.deviceAbis, this.deviceAbis.size, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0.value) })
        writer.writeOptionalValue(this.signing, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeBool(this.dryRun)
        writer.writeI32(this.installMethod.value)
        writer.writeBool(this.leaveOutFailed)
        writer.writeBool(this.trace)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchRequest {
            return PatchRequest(
                reader.readString(),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readSequence({ reader -> reader.readString() }),
                Trust.fromReader(reader),
                PatchSelection.fromReader(reader),
                PatchOutput.fromReader(reader),
                reader.readSequence({ reader -> Abi.fromValue(reader.readI32()) }),
                reader.readOptionalValue({ reader -> SigningIdentity.fromReader(reader) }),
                reader.readBool(),
                InstallMethod.fromValue(reader.readI32()),
                reader.readBool(),
                reader.readBool()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchRequest {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * What the caller asked for: the patches `preset` selects for the APK's
 * package, plus `enable`, minus `disable`.
 */
data class PatchSelection(
    val preset: PatchPreset = PatchPreset.RECOMMENDED,
    val enable: List<String>,
    val disable: List<String>,
    val options: Map<String, Map<String, OptionValue>>,
    /**
     * Run patches on app versions they were not declared for. The package
     * check still applies.
     */
    val ignoreVersions: Boolean = false
) {
    internal fun wireSize(): Int {
        return 4 + 4 + this.enable.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + this.disable.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + this.options.wireSize({ __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) }, { __boltffi_value_1 -> __boltffi_value_1.wireSize({ __boltffi_value_2 -> 4 + Utf8Codec.maxBytes(__boltffi_value_2) }, { __boltffi_value_3 -> __boltffi_value_3.wireSize() }) }) + 1
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeI32(this.preset.value)
        writer.writeSequence(this.enable, this.enable.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.disable, this.disable.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeMap(this.options, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) }, { writer, __boltffi_value_1 -> writer.writeMap(__boltffi_value_1, { writer, __boltffi_value_2 -> writer.writeString(__boltffi_value_2) }, { writer, __boltffi_value_3 -> __boltffi_value_3.writeTo(writer) }) })
        writer.writeBool(this.ignoreVersions)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchSelection {
            return PatchSelection(
                PatchPreset.fromValue(reader.readI32()),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readMap({ reader -> reader.readString() }, { reader -> reader.readMap({ reader -> reader.readString() }, { reader -> OptionValue.fromReader(reader) }) }),
                reader.readBool()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchSelection {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Ed25519 signer keys trusted by the caller, as 64-character hexadecimal strings.
 * Empty means no bundle is trusted. Validation happens before loading code.
 */
data class Trust(
    val keys: List<String>
) {
    internal fun wireSize(): Int {
        return 4 + this.keys.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.keys, this.keys.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): Trust {
            return Trust(
                reader.readSequence({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Trust {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A signing key as hosts store it: what `SigningIdentity::Files` points at.
 */
data class SigningKeyMaterial(
    /**
     * The private key in PKCS#8 DER.
     */
    val key: ByteArray,
    /**
     * The X.509 certificate in DER.
     */
    val cert: ByteArray
) {
    internal fun wireSize(): Int {
        return 4 + this.key.size + 4 + this.cert.size
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeBytes(this.key)
        writer.writeBytes(this.cert)
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): SigningKeyMaterial {
            return SigningKeyMaterial(
                reader.readBytes(),
                reader.readBytes()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): SigningKeyMaterial {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A patch's text in one locale. Fields the locale leaves untranslated are
 * absent and fall back as [`PatchSpec::text`] describes.
 */
data class PatchTranslation(
    /**
     * A BCP 47 tag, such as `de` or `pt-BR`.
     */
    val locale: String,
    val name: String? = null,
    val description: String? = null,
    val options: List<OptionTranslation>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.locale) + 1 + (this.name?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.description?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 4 + this.options.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.locale)
        writer.writeOptionalValue(this.name, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.description, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.options, this.options.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchTranslation {
            return PatchTranslation(
                reader.readString(),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readSequence({ reader -> OptionTranslation.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchTranslation {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * An option's text in the locale of the [`PatchTranslation`] that holds it.
 */
data class OptionTranslation(
    val key: String,
    val title: String? = null,
    val description: String? = null,
    /**
     * The presets whose labels this locale translates, by value.
     */
    val presets: List<OptionPreset>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.key) + 1 + (this.title?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.description?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 4 + this.presets.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.key)
        writer.writeOptionalValue(this.title, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.description, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.presets, this.presets.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionTranslation {
            return OptionTranslation(
                reader.readString(),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readSequence({ reader -> OptionPreset.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): OptionTranslation {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * What users see of a patch, in the locale [`PatchSpec::text`] picked for each field.
 */
data class PatchText(
    val name: String,
    val description: String,
    /**
     * In the order of [`PatchSpec::options`].
     */
    val options: List<OptionText>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.description) + 4 + this.options.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.description)
        writer.writeSequence(this.options, this.options.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchText {
            return PatchText(
                reader.readString(),
                reader.readString(),
                reader.readSequence({ reader -> OptionText.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PatchText {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class OptionText(
    val key: String,
    val title: String,
    val description: String,
    /**
     * In the order of [`OptionDeclaration::presets`](crate::OptionDeclaration::presets).
     */
    val presets: List<OptionPreset>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.key) + 4 + Utf8Codec.maxBytes(this.title) + 4 + Utf8Codec.maxBytes(this.description) + 4 + this.presets.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.key)
        writer.writeString(this.title)
        writer.writeString(this.description)
        writer.writeSequence(this.presets, this.presets.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionText {
            return OptionText(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readSequence({ reader -> OptionPreset.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): OptionText {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class AppVersion(
    val name: String? = null,
    val code: Int? = null
) {
    internal fun wireSize(): Int {
        return 1 + (this.name?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.code?.let { __boltffi_value_0 -> 4 } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.name, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.code, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): AppVersion {
            return AppVersion(
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readI32() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): AppVersion {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class VersionsRequest(
    val patches: List<PatchMetadata>,
    val `package`: String,
    /**
     * Versions more of their patches take rank first.
     */
    val preferredBundles: List<String>
) {
    internal fun wireSize(): Int {
        return 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 4 + Utf8Codec.maxBytes(this.`package`) + 4 + this.preferredBundles.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeString(this.`package`)
        writer.writeSequence(this.preferredBundles, this.preferredBundles.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): VersionsRequest {
            return VersionsRequest(
                reader.readSequence({ reader -> PatchMetadata.fromReader(reader) }),
                reader.readString(),
                reader.readSequence({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): VersionsRequest {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class VersionChoice(
    /**
     * None stands for any version.
     */
    val version: AppVersion? = null,
    /**
     * Patches for any version included.
     */
    val patches: UInt,
    /**
     * Preferred bundles first.
     */
    val bundles: List<String>
) {
    internal fun wireSize(): Int {
        return 1 + (this.version?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 4 + 4 + this.bundles.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.version, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeU32(this.patches)
        writer.writeSequence(this.bundles, this.bundles.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
    }

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): VersionChoice {
            return VersionChoice(
                reader.readOptionalValue({ reader -> AppVersion.fromReader(reader) }),
                reader.readU32(),
                reader.readSequence({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): VersionChoice {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * An Android ABI, named as a device's `Build.SUPPORTED_ABIS` lists it and as
 * an APK's `lib/<abi>/` folder holds its native libraries.
 */
enum class Abi(val value: Int) {
    ARM64_V8A(0),
    ARMEABI_V7A(1),
    ARMEABI(2),
    X86_64(3),
    X86(4),
    RISCV64(5),
    MIPS64(6),
    MIPS(7);

    companion object {
        fun fromValue(value: Int): Abi =
            entries.first { it.value == value }
    }
}


sealed class Compatibility {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * Declares no package, so it applies to every app and joins presets only when enabled by default.
     */
    object Universal : Compatibility() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    data class Packages(
        val packages: List<app.reseam.sdk.CompatiblePackage>
    ) : Compatibility() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.packages.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeSequence(this.packages, this.packages.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): Compatibility {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Universal
                1.toUInt() -> Packages(reader.readSequence({ reader -> app.reseam.sdk.CompatiblePackage.fromReader(reader) }))
                else -> throw IllegalArgumentException("unknown Compatibility tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): Compatibility {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Why a patch does not apply to an APK.
 */
sealed class Incompatibility {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * The patch is for named packages and the APK declares none.
     */
    object MissingPackage : Incompatibility() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    /**
     * The patch is not for the APK's package.
     */
    data class Package(
        val `package`: String
    ) : Incompatibility() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.`package`)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.`package`)
        }
    }
    /**
     * The patch is for the APK's package, but for other versions of it.
     */
    data class Version(
        val expectedNames: List<String>,
        val expectedCodes: IntArray,
        val name: String?,
        val code: Int?
    ) : Incompatibility() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.expectedNames.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 4 + this.expectedCodes.size * 4 + 1 + (this.name?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.code?.let { __boltffi_value_0 -> 4 } ?: 0)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeSequence(this.expectedNames, this.expectedNames.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
            writer.writeIntArray(this.expectedCodes)
            writer.writeOptionalValue(this.name, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
            writer.writeOptionalValue(this.code, { writer, __boltffi_value_0 -> writer.writeI32(__boltffi_value_0) })
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): Incompatibility {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> MissingPackage
                1.toUInt() -> Package(reader.readString())
                2.toUInt() -> Version(reader.readSequence({ reader -> reader.readString() }), reader.readIntArray(), reader.readOptionalValue({ reader -> reader.readString() }), reader.readOptionalValue({ reader -> reader.readI32() }))
                else -> throw IllegalArgumentException("unknown Incompatibility tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): Incompatibility {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


enum class ContainerFormat(val value: Int) {
    APKM(0),
    XAPK(1),
    /**
     * A ZIP holding the APKs at its root and nothing that describes them, as
     * Reseam writes split output.
     */
    APKS(2);

    companion object {
        fun fromValue(value: Int): ContainerFormat =
            entries.first { it.value == value }
    }
}


/**
 * The category of a failure reported across the host boundary.
 */
sealed class Problem {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    data class BundleTooOld(
        val bundle: String,
        val built: String,
        val running: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.bundle) + 4 + Utf8Codec.maxBytes(this.built) + 4 + Utf8Codec.maxBytes(this.running)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeString(this.bundle)
            writer.writeString(this.built)
            writer.writeString(this.running)
        }
    }
    data class EngineTooOld(
        val bundle: String,
        val built: String,
        val running: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.bundle) + 4 + Utf8Codec.maxBytes(this.built) + 4 + Utf8Codec.maxBytes(this.running)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.bundle)
            writer.writeString(this.built)
            writer.writeString(this.running)
        }
    }
    data class UntrustedBundle(
        val path: String,
        val publicKey: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path) + 4 + Utf8Codec.maxBytes(this.publicKey)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeString(this.path)
            writer.writeString(this.publicKey)
        }
    }
    data class UnreadableBundle(
        val path: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeString(this.path)
        }
    }
    data class UnreadableApk(
        val path: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
            writer.writeString(this.path)
        }
    }
    data class PatchesFailed(
        val patches: List<app.reseam.sdk.PatchRef>
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
            writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        }
    }
    data class SingleFileComponents(
        val components: ULong
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 8
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(6.toUInt())
            writer.writeU64(this.components)
        }
    }
    data class InstalledAppDiffers(
        val `package`: String,
        val installed: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.`package`) + 4 + Utf8Codec.maxBytes(this.installed)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(7.toUInt())
            writer.writeString(this.`package`)
            writer.writeString(this.installed)
        }
    }
    data class AppNotInstalled(
        val `package`: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.`package`)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(8.toUInt())
            writer.writeString(this.`package`)
        }
    }
    object KeystoreLocked : Problem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(9.toUInt())
        }
    }
    object KeystoreEmpty : Problem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(10.toUInt())
        }
    }
    object UnsupportedSigningKey : Problem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(11.toUInt())
        }
    }
    data class UnknownPreset(
        val value: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.value)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(12.toUInt())
            writer.writeString(this.value)
        }
    }
    data class UnknownAbi(
        val value: String
    ) : Problem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.value)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(13.toUInt())
            writer.writeString(this.value)
        }
    }
    object Other : Problem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(14.toUInt())
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): Problem {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> BundleTooOld(reader.readString(), reader.readString(), reader.readString())
                1.toUInt() -> EngineTooOld(reader.readString(), reader.readString(), reader.readString())
                2.toUInt() -> UntrustedBundle(reader.readString(), reader.readString())
                3.toUInt() -> UnreadableBundle(reader.readString())
                4.toUInt() -> UnreadableApk(reader.readString())
                5.toUInt() -> PatchesFailed(reader.readSequence({ reader -> app.reseam.sdk.PatchRef.fromReader(reader) }))
                6.toUInt() -> SingleFileComponents(reader.readU64())
                7.toUInt() -> InstalledAppDiffers(reader.readString(), reader.readString())
                8.toUInt() -> AppNotInstalled(reader.readString())
                9.toUInt() -> KeystoreLocked
                10.toUInt() -> KeystoreEmpty
                11.toUInt() -> UnsupportedSigningKey
                12.toUInt() -> UnknownPreset(reader.readString())
                13.toUInt() -> UnknownAbi(reader.readString())
                14.toUInt() -> Other
                else -> throw IllegalArgumentException("unknown Problem tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): Problem {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class ApplicationIcon {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * An encoded PNG, WebP or JPEG.
     */
    data class Bitmap(
        val field0: ByteArray
    ) : ApplicationIcon() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.field0.size
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeBytes(this.field0)
        }
    }
    /**
     * Layers on a 108dp canvas of which a launcher shows the central 72dp.
     */
    data class Adaptive(
        val background: app.reseam.sdk.IconLayer,
        val foreground: app.reseam.sdk.IconLayer
    ) : ApplicationIcon() {
        internal override fun wireSize(): Int {
            return 4 + this.background.wireSize() + this.foreground.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.background.writeTo(writer)
            this.foreground.writeTo(writer)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): ApplicationIcon {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Bitmap(reader.readBytes())
                1.toUInt() -> Adaptive(app.reseam.sdk.IconLayer.fromReader(reader), app.reseam.sdk.IconLayer.fromReader(reader))
                else -> throw IllegalArgumentException("unknown ApplicationIcon tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): ApplicationIcon {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class IconLayer {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    data class Bitmap(
        val field0: ByteArray
    ) : IconLayer() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.field0.size
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeBytes(this.field0)
        }
    }
    /**
     * ARGB.
     */
    data class Color(
        val field0: UInt
    ) : IconLayer() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeU32(this.field0)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): IconLayer {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Bitmap(reader.readBytes())
                1.toUInt() -> Color(reader.readU32())
                else -> throw IllegalArgumentException("unknown IconLayer tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): IconLayer {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


enum class LogLevel(val value: Int) {
    DEBUG(0),
    INFO(1),
    WARN(2);

    companion object {
        fun fromValue(value: Int): LogLevel =
            entries.first { it.value == value }
    }
}


enum class PatchPhase(val value: Int) {
    OPEN_APK(0),
    LOAD_BUNDLES(1),
    VALIDATE_PATCHES(2),
    APPLY_PATCHES(3),
    WRITE_UNSIGNED_ARTIFACTS(4),
    LOAD_SIGNING_KEY(5),
    REWRITE_OUTPUT(6),
    SIGN_ARTIFACTS(7);

    companion object {
        fun fromValue(value: Int): PatchPhase =
            entries.first { it.value == value }
    }
}


enum class MountNamespace(val value: Int) {
    /**
     * The device's own, where apps see the mounts: run with `sh`.
     */
    GLOBAL(0),
    /**
     * A copy only the script sees: run with `unshare -m sh`.
     */
    PRIVATE(1);

    companion object {
        fun fromValue(value: Int): MountNamespace =
            entries.first { it.value == value }
    }
}


enum class OptionType(val value: Int) {
    STRING(0),
    BOOL(1),
    INT(2),
    FLOAT(3),
    STRING_LIST(4),
    PATH(5);

    companion object {
        fun fromValue(value: Int): OptionType =
            entries.first { it.value == value }
    }
}


sealed class OptionValue {
    internal abstract fun wireSize(): kotlin.Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    data class Text(
        val field0: String
    ) : OptionValue() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.field0)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeString(this.field0)
        }
    }
    data class Bool(
        val field0: Boolean
    ) : OptionValue() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 1
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeBool(this.field0)
        }
    }
    /**
     * A Java long; values beyond 2^53 cross JSON hosts as `bigint`.
     */
    data class Int(
        val field0: Long
    ) : OptionValue() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 8
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeI64(this.field0)
        }
    }
    data class Float(
        val field0: Double
    ) : OptionValue() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 8
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeF64(this.field0)
        }
    }
    data class TextList(
        val field0: List<String>
    ) : OptionValue() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4 + this.field0.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
            writer.writeSequence(this.field0, this.field0.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        }
    }
    data class Path(
        val field0: String
    ) : OptionValue() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.field0)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
            writer.writeString(this.field0)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionValue {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Text(reader.readString())
                1.toUInt() -> Bool(reader.readBool())
                2.toUInt() -> Int(reader.readI64())
                3.toUInt() -> Float(reader.readF64())
                4.toUInt() -> TextList(reader.readSequence({ reader -> reader.readString() }))
                5.toUInt() -> Path(reader.readString())
                else -> throw IllegalArgumentException("unknown OptionValue tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): OptionValue {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Why a value does not fit an option.
 */
sealed class OptionProblem : Exception() {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * The option is required, has no default, and was given no value.
     */
    object Missing : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    /**
     * The patch declares no option with this key.
     */
    object Undeclared : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
        }
    }
    data class WrongType(
        val expected: app.reseam.sdk.OptionType,
        val `actual`: app.reseam.sdk.OptionType
    ) : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeI32(this.expected.value)
            writer.writeI32(this.`actual`.value)
        }
    }
    object NotABool : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
        }
    }
    /**
     * Not a whole number a Java long holds.
     */
    object NotAnInteger : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
        }
    }
    /**
     * Not a finite decimal number.
     */
    object NotANumber : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
        }
    }
    /**
     * `value` is not among the choices the option declares.
     */
    data class NotAllowed(
        val value: String,
        val allowed: List<String>
    ) : OptionProblem() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.value) + 4 + this.allowed.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(6.toUInt())
            writer.writeString(this.value)
            writer.writeSequence(this.allowed, this.allowed.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): OptionProblem {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Missing
                1.toUInt() -> Undeclared
                2.toUInt() -> WrongType(app.reseam.sdk.OptionType.fromValue(reader.readI32()), app.reseam.sdk.OptionType.fromValue(reader.readI32()))
                3.toUInt() -> NotABool
                4.toUInt() -> NotAnInteger
                5.toUInt() -> NotANumber
                6.toUInt() -> NotAllowed(reader.readString(), reader.readSequence({ reader -> reader.readString() }))
                else -> throw IllegalArgumentException("unknown OptionProblem tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): OptionProblem {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class RunEvent {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    data class Info(
        val message: String
    ) : RunEvent() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.message)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeString(this.message)
        }
    }
    /**
     * The run moved on to `phase`. Opening the APK happens before the run
     * starts, so it is never reported.
     */
    data class PhaseStarted(
        val phase: app.reseam.sdk.PatchPhase
    ) : RunEvent() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeI32(this.phase.value)
        }
    }
    data class PatchStarted(
        val patch: app.reseam.sdk.PatchRef
    ) : RunEvent() {
        internal override fun wireSize(): Int {
            return 4 + this.patch.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            this.patch.writeTo(writer)
        }
    }
    data class PatchLog(
        val field0: app.reseam.sdk.LogEntry
    ) : RunEvent() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class PatchFinished(
        val patch: app.reseam.sdk.PatchRef,
        val status: app.reseam.sdk.PatchStatus
    ) : RunEvent() {
        internal override fun wireSize(): Int {
            return 4 + this.patch.wireSize() + this.status.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
            this.patch.writeTo(writer)
            this.status.writeTo(writer)
        }
    }
    /**
     * Finished patches whose results no longer hold: a patch that ran before
     * them could not apply, so the run went back to before it. They run again.
     */
    data class PatchesReverted(
        val patches: List<app.reseam.sdk.PatchRef>
    ) : RunEvent() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
            writer.writeSequence(this.patches, this.patches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): RunEvent {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Info(reader.readString())
                1.toUInt() -> PhaseStarted(app.reseam.sdk.PatchPhase.fromValue(reader.readI32()))
                2.toUInt() -> PatchStarted(app.reseam.sdk.PatchRef.fromReader(reader))
                3.toUInt() -> PatchLog(app.reseam.sdk.LogEntry.fromReader(reader))
                4.toUInt() -> PatchFinished(app.reseam.sdk.PatchRef.fromReader(reader), app.reseam.sdk.PatchStatus.fromReader(reader))
                5.toUInt() -> PatchesReverted(reader.readSequence({ reader -> app.reseam.sdk.PatchRef.fromReader(reader) }))
                else -> throw IllegalArgumentException("unknown RunEvent tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): RunEvent {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class PatchArtifact {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    data class SingleFile(
        val path: String
    ) : PatchArtifact() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeString(this.path)
        }
    }
    data class SplitDir(
        val path: String
    ) : PatchArtifact() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.path)
        }
    }
    data class SplitArchive(
        val path: String
    ) : PatchArtifact() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeString(this.path)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchArtifact {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> SingleFile(reader.readString())
                1.toUInt() -> SplitDir(reader.readString())
                2.toUInt() -> SplitArchive(reader.readString())
                else -> throw IllegalArgumentException("unknown PatchArtifact tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): PatchArtifact {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class PatchStatus {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    object Applied : PatchStatus() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    data class Skipped(
        val reason: String
    ) : PatchStatus() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.reason)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.reason)
        }
    }
    /**
     * Left out of a mount build because the patch changes the manifest or native code the
     * installed app loads from libraries it extracted, which the run undid, or rewrites the
     * written APK.
     */
    data class Unmountable(
        val reason: String
    ) : PatchStatus() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.reason)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeString(this.reason)
        }
    }
    data class Failed(
        val reason: String
    ) : PatchStatus() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.reason)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeString(this.reason)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchStatus {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Applied
                1.toUInt() -> Skipped(reader.readString())
                2.toUInt() -> Unmountable(reader.readString())
                3.toUInt() -> Failed(reader.readString())
                else -> throw IllegalArgumentException("unknown PatchStatus tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): PatchStatus {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A bulk selection clients offer next to toggling patches one by one.
 */
enum class PatchPreset(val value: Int) {
    /**
     * The patches their authors enable by default.
     */
    RECOMMENDED(0),
    ALL(1),
    NONE(2);

    companion object {
        fun fromValue(value: Int): PatchPreset =
            entries.first { it.value == value }
    }
}


/**
 * Whether the run would execute a patch.
 */
sealed class PlannedRun {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * Neither selected nor needed.
     */
    object Off : PlannedRun() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    object Runs : PlannedRun() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
        }
    }
    /**
     * Covered, but left out before running, for `reason`.
     */
    data class Skipped(
        val reason: String
    ) : PlannedRun() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.reason)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeString(this.reason)
        }
    }
    /**
     * Covered, but left out of a mount build.
     */
    data class Unmountable(
        val reason: String
    ) : PlannedRun() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.reason)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeString(this.reason)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PlannedRun {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Off
                1.toUInt() -> Runs
                2.toUInt() -> Skipped(reader.readString())
                3.toUInt() -> Unmountable(reader.readString())
                else -> throw IllegalArgumentException("unknown PlannedRun tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): PlannedRun {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * How patching the app of a build again, with its selection, would differ
 * from the build.
 */
sealed class PatchChange {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * A patch the build took up whose code or files changed since.
     */
    data class Changed(
        val patch: app.reseam.sdk.PatchRef
    ) : PatchChange() {
        internal override fun wireSize(): Int {
            return 4 + this.patch.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            this.patch.writeTo(writer)
        }
    }
    /**
     * A patch the build lacks that patching again would take up.
     */
    data class Added(
        val patch: app.reseam.sdk.PatchRef
    ) : PatchChange() {
        internal override fun wireSize(): Int {
            return 4 + this.patch.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.patch.writeTo(writer)
        }
    }
    /**
     * A patch the build took up that patching again would not.
     */
    data class Removed(
        val patch: app.reseam.sdk.PatchRef
    ) : PatchChange() {
        internal override fun wireSize(): Int {
            return 4 + this.patch.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            this.patch.writeTo(writer)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchChange {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Changed(app.reseam.sdk.PatchRef.fromReader(reader))
                1.toUInt() -> Added(app.reseam.sdk.PatchRef.fromReader(reader))
                2.toUInt() -> Removed(app.reseam.sdk.PatchRef.fromReader(reader))
                else -> throw IllegalArgumentException("unknown PatchChange tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): PatchChange {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Which releases a user follows.
 */
enum class ReleaseChannel(val value: Int) {
    STABLE(0),
    /**
     * Prereleases and stable releases, whichever is newer.
     */
    PRERELEASE(1);

    companion object {
        fun fromValue(value: Int): ReleaseChannel =
            entries.first { it.value == value }
    }
}


/**
 * The key a run signs its output with.
 */
sealed class SigningIdentity {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * A PKCS#8 key and its DER certificate. Both are generated on first use
     * when both are missing; exactly one existing file is an error, and
     * existing files are never replaced.
     */
    data class Files(
        val key: String,
        val cert: String
    ) : SigningIdentity() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.key) + 4 + Utf8Codec.maxBytes(this.cert)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeString(this.key)
            writer.writeString(this.cert)
        }
    }
    /**
     * The first private key in a PKCS#12 keystore, which `password` opens.
     */
    data class Pkcs12(
        val path: String,
        val password: String
    ) : SigningIdentity() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path) + 4 + Utf8Codec.maxBytes(this.password)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.path)
            writer.writeString(this.password)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): SigningIdentity {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Files(reader.readString(), reader.readString())
                1.toUInt() -> Pkcs12(reader.readString(), reader.readString())
                else -> throw IllegalArgumentException("unknown SigningIdentity tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): SigningIdentity {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class PatchOutput {
    internal abstract fun wireSize(): Int

    internal abstract fun writeTo(writer: WireWriter)

    internal fun toByteArray(): ByteArray {
        val buffer = WireWriterPool.acquire(wireSize())
        val writer = buffer.writer
        try {
            writeTo(writer)
            return buffer.bytes()
        } finally {
            buffer.close()
        }
    }


    /**
     * Use `path` as a directory for splits, or append `.apk` for one component.
     */
    data class Auto(
        val path: String
    ) : PatchOutput() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeString(this.path)
        }
    }
    data class SingleFile(
        val path: String
    ) : PatchOutput() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.path)
        }
    }
    data class SplitDir(
        val path: String
    ) : PatchOutput() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeString(this.path)
        }
    }
    /**
     * Every component in one APKS file at `path`, which users can share and
     * split installers read.
     */
    data class SplitArchive(
        val path: String
    ) : PatchOutput() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.path)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeString(this.path)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): PatchOutput {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Auto(reader.readString())
                1.toUInt() -> SingleFile(reader.readString())
                2.toUInt() -> SplitDir(reader.readString())
                3.toUInt() -> SplitArchive(reader.readString())
                else -> throw IllegalArgumentException("unknown PatchOutput tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): PatchOutput {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * How the patched app reaches the device.
 */
enum class InstallMethod(val value: Int) {
    /**
     * The output is installed as an app of its own.
     */
    INSTALL(0),
    /**
     * The output replaces the files of the installed app in place. The system
     * keeps the manifest it read from the installed app, so a mount build
     * leaves out every patch that changes the manifest. An app that extracts
     * its native libraries at install loads those copies, so for such an app
     * it also leaves out every patch that edits native code.
     */
    MOUNT(1);

    companion object {
        fun fromValue(value: Int): InstallMethod =
            entries.first { it.value == value }
    }
}

class PreparedInspection internal constructor(internal val handle: Long) : AutoCloseable {
    private val __boltffi_closed = java.util.concurrent.atomic.AtomicBoolean(false)

    override fun close() {
        if (__boltffi_closed.compareAndSet(false, true)) {
            Native.boltffi_release_class_reseam_sdk_native_inspection_prepared_inspection(handle)
        }
    }

    internal fun __boltffiTakeHandle(): Long {
        check(__boltffi_closed.compareAndSet(false, true)) { "PreparedInspection is closed" }
        return handle
    }

    internal fun boltffiHandle(): Long {
        check(!__boltffi_closed.get()) { "PreparedInspection is closed" }
        return handle
    }

    constructor(request: InspectRequest) : this(new(request).handle)

    companion object {
        fun new(request: InspectRequest): PreparedInspection {
            val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
            val __boltffi_request_writer = __boltffi_request_wire.writer
            request.writeTo(__boltffi_request_writer)
            try {
                return PreparedInspection(try { Native.boltffi_init_class_reseam_sdk_native_inspection_prepared_inspection_new(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } })
            } finally {
                __boltffi_request_wire.close()
            }
        }
    }

    fun metadata(): InspectResponse {
        val __boltffi_result = try { Native.boltffi_method_class_reseam_sdk_native_inspection_prepared_inspection_metadata(this.boltffiHandle()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return InspectResponse.fromReader(__boltffi_reader)
    }

    /**
     * Consumes the preparation even if patching fails. Trust is rechecked using
     * this request, and bundle payloads are verified before loading code.
     */
    fun patch(request: PatchRequest, onEvent: ClosureRunEvent): PatchOutcome {
        val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
        val __boltffi_request_writer = __boltffi_request_wire.writer
        request.writeTo(__boltffi_request_writer)
        try {
            val __boltffi_result = try { Native.boltffi_method_class_reseam_sdk_native_inspection_prepared_inspection_patch(this.boltffiHandle(), __boltffi_request_wire.directBuffer(), __boltffi_request_wire.size(), ClosureReseam_modelOutcomeRunEventCallbacks.insert(onEvent)) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
            val __boltffi_reader = WireReader(__boltffi_result)
            return PatchOutcome.fromReader(__boltffi_reader)
        } finally {
            __boltffi_request_wire.close()
        }
    }
}

class ApkInspection internal constructor(internal val handle: Long) : AutoCloseable {
    private val __boltffi_closed = java.util.concurrent.atomic.AtomicBoolean(false)

    override fun close() {
        if (__boltffi_closed.compareAndSet(false, true)) {
            Native.boltffi_release_class_reseam_sdk_native_inspection_apk_inspection(handle)
        }
    }

    internal fun __boltffiTakeHandle(): Long {
        check(__boltffi_closed.compareAndSet(false, true)) { "ApkInspection is closed" }
        return handle
    }

    internal fun boltffiHandle(): Long {
        check(!__boltffi_closed.get()) { "ApkInspection is closed" }
        return handle
    }

    /**
     * Opens an APK or container, reporting unreadable input as a typed problem.
     */
    constructor(apkPath: String, splitPaths: List<String>) : this(new(apkPath, splitPaths).handle)

    companion object {
        /**
         * Opens an APK or container, reporting unreadable input as a typed problem.
         */
        fun new(apkPath: String, splitPaths: List<String>): ApkInspection {
            val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
            val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
            __boltffi_apkPath_writer.writeString(apkPath)
            val __boltffi_splitPaths_wire = WireWriterPool.acquire(4 + splitPaths.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
            val __boltffi_splitPaths_writer = __boltffi_splitPaths_wire.writer
            __boltffi_splitPaths_writer.writeSequence(splitPaths, splitPaths.size, { __boltffi_splitPaths_writer, __boltffi_value_0 -> __boltffi_splitPaths_writer.writeString(__boltffi_value_0) })
            try {
                return ApkInspection(try { Native.boltffi_init_class_reseam_sdk_native_inspection_apk_inspection_new(__boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), __boltffi_splitPaths_wire.directBuffer(), __boltffi_splitPaths_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } })
            } finally {
                __boltffi_apkPath_wire.close()
                __boltffi_splitPaths_wire.close()
            }
        }
    }

    fun metadata(): ApkMetadata {
        val __boltffi_result = try { Native.boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_metadata(this.boltffiHandle()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return ApkMetadata.fromReader(__boltffi_reader)
    }

    fun basePath(): String {
        val __boltffi_result = try { Native.boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_base_path(this.boltffiHandle()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readString()
    }

    fun splitPaths(): List<String> {
        val __boltffi_result = try { Native.boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_split_paths(this.boltffiHandle()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readSequence({ __boltffi_reader -> __boltffi_reader.readString() })
    }

    /**
     * A bitmap or adaptive icon, or none when the APK declares no usable icon.
     */
    fun applicationIcon(): ApplicationIcon? {
        val __boltffi_result = try { Native.boltffi_method_class_reseam_sdk_native_inspection_apk_inspection_application_icon(this.boltffiHandle()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readOptionalValue({ __boltffi_reader -> ApplicationIcon.fromReader(__boltffi_reader) })
    }
}

/**
 * The ABI `name` stands for, as a device's `Build.SUPPORTED_ABIS` lists it.
 * Null for a name Android doesn't use.
 */
fun abiNamed(name: String): Abi? {
    val __boltffi_name_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(name))
    val __boltffi_name_writer = __boltffi_name_wire.writer
    __boltffi_name_writer.writeString(name)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_sdk_native_device_abi_named(__boltffi_name_wire.directBuffer(), __boltffi_name_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readOptionalValue({ __boltffi_reader -> Abi.fromValue(__boltffi_reader.readI32()) })
    } finally {
        __boltffi_name_wire.close()
    }
}

/**
 * The name Android gives `abi`, such as `arm64-v8a`.
 */
fun abiName(abi: Abi): String {
    val __boltffi_result = Native.boltffi_function_reseam_sdk_native_device_abi_name(abi.value) ?: throw IllegalStateException("null buffer returned")
    val __boltffi_reader = WireReader(__boltffi_result)
    return __boltffi_reader.readString()
}

/**
 * Dex metadata to write into an install session beside the base APK at
 * `apkPath`, named like it with `.dm` in place of `.apk`, for a device running
 * API level `sdk`. The installer then compiles the app with its baseline
 * profile. Null when the APK ships no profile or the release reads none at
 * install.
 */
fun dexMetadata(apkPath: String, sdk: UInt): ByteArray? {
    val __boltffi_apkPath_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(apkPath))
    val __boltffi_apkPath_writer = __boltffi_apkPath_wire.writer
    __boltffi_apkPath_writer.writeString(apkPath)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_dex_metadata(__boltffi_apkPath_wire.directBuffer(), __boltffi_apkPath_wire.size(), sdk.toInt()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readOptionalValue({ __boltffi_reader -> __boltffi_reader.readBytes() })
    } finally {
        __boltffi_apkPath_wire.close()
    }
}

/**
 * Packs the split APKs at `apkPaths` into a new APKS file at `destination`,
 * each under its file name. Fails when `destination` exists.
 */
fun writeSplitArchive(apkPaths: List<String>, destination: String) {
    val __boltffi_apkPaths_wire = WireWriterPool.acquire(4 + apkPaths.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_apkPaths_writer = __boltffi_apkPaths_wire.writer
    __boltffi_apkPaths_writer.writeSequence(apkPaths, apkPaths.size, { __boltffi_apkPaths_writer, __boltffi_value_0 -> __boltffi_apkPaths_writer.writeString(__boltffi_value_0) })
    val __boltffi_destination_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(destination))
    val __boltffi_destination_writer = __boltffi_destination_wire.writer
    __boltffi_destination_writer.writeString(destination)
    try {
        try { Native.boltffi_function_reseam_sdk_native_device_write_split_archive(__boltffi_apkPaths_wire.directBuffer(), __boltffi_apkPaths_wire.size(), __boltffi_destination_wire.directBuffer(), __boltffi_destination_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } }
    } finally {
        __boltffi_apkPaths_wire.close()
        __boltffi_destination_wire.close()
    }
}

/**
 * A root script that prints what `installedApp` reads about `packageName`.
 */
fun mountQueryScript(packageName: String): RootScript {
    val __boltffi_packageName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(packageName))
    val __boltffi_packageName_writer = __boltffi_packageName_wire.writer
    __boltffi_packageName_writer.writeString(packageName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_mount_query_script(__boltffi_packageName_wire.directBuffer(), __boltffi_packageName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return RootScript.fromReader(__boltffi_reader)
    } finally {
        __boltffi_packageName_wire.close()
    }
}

/**
 * The installed app the output of `mountQueryScript` describes; null when it
 * is not installed.
 */
fun installedApp(output: String): InstalledApp? {
    val __boltffi_output_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(output))
    val __boltffi_output_writer = __boltffi_output_wire.writer
    __boltffi_output_writer.writeString(output)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_installed_app(__boltffi_output_wire.directBuffer(), __boltffi_output_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readOptionalValue({ __boltffi_reader -> InstalledApp.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_output_wire.close()
    }
}

/**
 * A root script that mounts a patched build over the installed app and keeps
 * it mounted across reboots. Fails with `InstalledAppDiffers` when the build
 * does not match the installed version and splits.
 */
fun mountScript(request: MountRequest): RootScript {
    val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
    val __boltffi_request_writer = __boltffi_request_wire.writer
    request.writeTo(__boltffi_request_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_mount_script(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return RootScript.fromReader(__boltffi_reader)
    } finally {
        __boltffi_request_wire.close()
    }
}

/**
 * Whether the output of `mountStatusScript` says the build is mounted.
 */
fun isMounted(output: String): Boolean {
    val __boltffi_output_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(output))
    val __boltffi_output_writer = __boltffi_output_wire.writer
    __boltffi_output_writer.writeString(output)
    try {
        return Native.boltffi_function_reseam_sdk_native_device_is_mounted(__boltffi_output_wire.directBuffer(), __boltffi_output_wire.size())
    } finally {
        __boltffi_output_wire.close()
    }
}

/**
 * A root script that removes the patched build from the device, taking it
 * off the installed app when it is mounted.
 */
fun unmountScript(packageName: String): RootScript {
    val __boltffi_packageName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(packageName))
    val __boltffi_packageName_writer = __boltffi_packageName_wire.writer
    __boltffi_packageName_writer.writeString(packageName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_unmount_script(__boltffi_packageName_wire.directBuffer(), __boltffi_packageName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return RootScript.fromReader(__boltffi_reader)
    } finally {
        __boltffi_packageName_wire.close()
    }
}

/**
 * A root script that prints whether the patched build covers the installed
 * app, which `isMounted` reads.
 */
fun mountStatusScript(packageName: String): RootScript {
    val __boltffi_packageName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(packageName))
    val __boltffi_packageName_writer = __boltffi_packageName_wire.writer
    __boltffi_packageName_writer.writeString(packageName)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_mount_status_script(__boltffi_packageName_wire.directBuffer(), __boltffi_packageName_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return RootScript.fromReader(__boltffi_reader)
    } finally {
        __boltffi_packageName_wire.close()
    }
}

/**
 * A root script that prints the installed app's own `file` from under its
 * mount.
 */
fun originalApkScript(packageName: String, `file`: String): RootScript {
    val __boltffi_packageName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(packageName))
    val __boltffi_packageName_writer = __boltffi_packageName_wire.writer
    __boltffi_packageName_writer.writeString(packageName)
    val __boltffi_file_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(`file`))
    val __boltffi_file_writer = __boltffi_file_wire.writer
    __boltffi_file_writer.writeString(`file`)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_original_apk_script(__boltffi_packageName_wire.directBuffer(), __boltffi_packageName_wire.size(), __boltffi_file_wire.directBuffer(), __boltffi_file_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return RootScript.fromReader(__boltffi_reader)
    } finally {
        __boltffi_packageName_wire.close()
        __boltffi_file_wire.close()
    }
}

/**
 * A root script that installs the APK and `.dm` files at `files` as an
 * update of `packageName` and prints the package manager's answer.
 */
fun installScript(packageName: String, files: List<String>): RootScript {
    val __boltffi_packageName_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(packageName))
    val __boltffi_packageName_writer = __boltffi_packageName_wire.writer
    __boltffi_packageName_writer.writeString(packageName)
    val __boltffi_files_wire = WireWriterPool.acquire(4 + files.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_files_writer = __boltffi_files_wire.writer
    __boltffi_files_writer.writeSequence(files, files.size, { __boltffi_files_writer, __boltffi_value_0 -> __boltffi_files_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_device_install_script(__boltffi_packageName_wire.directBuffer(), __boltffi_packageName_wire.size(), __boltffi_files_wire.directBuffer(), __boltffi_files_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return RootScript.fromReader(__boltffi_reader)
    } finally {
        __boltffi_packageName_wire.close()
        __boltffi_files_wire.close()
    }
}

/**
 * Inspects APK and bundle metadata without running patches.
 */
fun inspect(request: InspectRequest): InspectResponse {
    val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
    val __boltffi_request_writer = __boltffi_request_wire.writer
    request.writeTo(__boltffi_request_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_inspection_inspect(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return InspectResponse.fromReader(__boltffi_reader)
    } finally {
        __boltffi_request_wire.close()
    }
}

/**
 * What users who read `locales`, BCP 47 tags most preferred first, see of
 * `spec`. Each field falls back as [`PatchSpec::text`] describes.
 */
fun patchText(spec: PatchSpec, locales: List<String>): PatchText {
    val __boltffi_spec_wire = WireWriterPool.acquire(spec.wireSize())
    val __boltffi_spec_writer = __boltffi_spec_wire.writer
    spec.writeTo(__boltffi_spec_writer)
    val __boltffi_locales_wire = WireWriterPool.acquire(4 + locales.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size })
    val __boltffi_locales_writer = __boltffi_locales_wire.writer
    __boltffi_locales_writer.writeSequence(locales, locales.size, { __boltffi_locales_writer, __boltffi_value_0 -> __boltffi_locales_writer.writeString(__boltffi_value_0) })
    try {
        val __boltffi_result = Native.boltffi_function_reseam_sdk_native_inspection_patch_text(__boltffi_spec_wire.directBuffer(), __boltffi_spec_wire.size(), __boltffi_locales_wire.directBuffer(), __boltffi_locales_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return PatchText.fromReader(__boltffi_reader)
    } finally {
        __boltffi_spec_wire.close()
        __boltffi_locales_wire.close()
    }
}

/**
 * Runs a patch request end to end. Progress is delivered on the calling
 * thread; the callback must return promptly and must not re-enter the engine.
 */
fun patch(request: PatchRequest, onEvent: ClosureRunEvent): PatchOutcome {
    val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
    val __boltffi_request_writer = __boltffi_request_wire.writer
    request.writeTo(__boltffi_request_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_inspection_patch(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size(), ClosureReseam_modelOutcomeRunEventCallbacks.insert(onEvent)) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return PatchOutcome.fromReader(__boltffi_reader)
    } finally {
        __boltffi_request_wire.close()
    }
}

/**
 * What a run of the request's selection would do for its target app, from
 * patch metadata alone. Selection entries that name no patch are listed
 * instead of failing.
 */
fun plan(request: PlanRequest): SelectionPlan {
    val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
    val __boltffi_request_writer = __boltffi_request_wire.writer
    request.writeTo(__boltffi_request_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_selection_plan(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return SelectionPlan.fromReader(__boltffi_reader)
    } finally {
        __boltffi_request_wire.close()
    }
}

/**
 * How patching the app of the request's build again, with the patches
 * available now, would differ from that build; empty when it would not.
 */
fun changes(request: ChangesRequest): List<PatchChange> {
    val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
    val __boltffi_request_writer = __boltffi_request_wire.writer
    request.writeTo(__boltffi_request_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_selection_changes(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readSequence({ __boltffi_reader -> PatchChange.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_request_wire.close()
    }
}

/**
 * Recommended first: most patches of the preferred bundles, then most
 * patches, then newest. Any version last.
 */
fun versions(request: VersionsRequest): List<VersionChoice> {
    val __boltffi_request_wire = WireWriterPool.acquire(request.wireSize())
    val __boltffi_request_writer = __boltffi_request_wire.writer
    request.writeTo(__boltffi_request_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_sdk_native_selection_versions(__boltffi_request_wire.directBuffer(), __boltffi_request_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readSequence({ __boltffi_reader -> VersionChoice.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_request_wire.close()
    }
}

/**
 * Positive when `a` is newer, negative when older, zero when the same or
 * unknown. Codes decide when both have one.
 */
fun compareAppVersions(a: AppVersion, b: AppVersion): Int {
    val __boltffi_a_wire = WireWriterPool.acquire(a.wireSize())
    val __boltffi_a_writer = __boltffi_a_wire.writer
    a.writeTo(__boltffi_a_writer)
    val __boltffi_b_wire = WireWriterPool.acquire(b.wireSize())
    val __boltffi_b_writer = __boltffi_b_wire.writer
    b.writeTo(__boltffi_b_writer)
    try {
        return Native.boltffi_function_reseam_sdk_native_selection_compare_app_versions(__boltffi_a_wire.directBuffer(), __boltffi_a_wire.size(), __boltffi_b_wire.directBuffer(), __boltffi_b_wire.size())
    } finally {
        __boltffi_a_wire.close()
        __boltffi_b_wire.close()
    }
}

/**
 * Reads `text` as a value of `option`, as a user types it: `true` or
 * `false`, a number, one list item per line, or the text itself.
 */
fun parseOption(option: OptionDeclaration, text: String): OptionValue {
    val __boltffi_option_wire = WireWriterPool.acquire(option.wireSize())
    val __boltffi_option_writer = __boltffi_option_wire.writer
    option.writeTo(__boltffi_option_writer)
    val __boltffi_text_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(text))
    val __boltffi_text_writer = __boltffi_text_wire.writer
    __boltffi_text_writer.writeString(text)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_selection_parse_option(__boltffi_option_wire.directBuffer(), __boltffi_option_wire.size(), __boltffi_text_wire.directBuffer(), __boltffi_text_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw OptionProblem.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return OptionValue.fromReader(__boltffi_reader)
    } finally {
        __boltffi_option_wire.close()
        __boltffi_text_wire.close()
    }
}

/**
 * The text form of `value`, which `parseOption` reads back as the same value.
 */
fun optionText(value: OptionValue): String {
    val __boltffi_value_wire = WireWriterPool.acquire(value.wireSize())
    val __boltffi_value_writer = __boltffi_value_wire.writer
    value.writeTo(__boltffi_value_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_sdk_native_selection_option_text(__boltffi_value_wire.directBuffer(), __boltffi_value_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readString()
    } finally {
        __boltffi_value_wire.close()
    }
}

/**
 * The first private key in a PKCS#12 keystore, which `password` opens. A
 * wrong password fails as `KeystoreLocked`.
 */
fun importPkcs12(keystore: ByteArray, password: String): SigningKeyMaterial {
    val __boltffi_keystore_wire = WireWriterPool.acquire(4 + keystore.size)
    val __boltffi_keystore_writer = __boltffi_keystore_wire.writer
    __boltffi_keystore_writer.writeBytes(keystore)
    val __boltffi_password_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(password))
    val __boltffi_password_writer = __boltffi_password_wire.writer
    __boltffi_password_writer.writeString(password)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_signing_import_pkcs12(__boltffi_keystore_wire.directBuffer(), __boltffi_keystore_wire.size(), __boltffi_password_wire.directBuffer(), __boltffi_password_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return SigningKeyMaterial.fromReader(__boltffi_reader)
    } finally {
        __boltffi_keystore_wire.close()
        __boltffi_password_wire.close()
    }
}

/**
 * `material` as a PKCS#12 keystore that `password` opens.
 */
fun exportPkcs12(material: SigningKeyMaterial, password: String): ByteArray {
    val __boltffi_material_wire = WireWriterPool.acquire(material.wireSize())
    val __boltffi_material_writer = __boltffi_material_wire.writer
    material.writeTo(__boltffi_material_writer)
    val __boltffi_password_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(password))
    val __boltffi_password_writer = __boltffi_password_wire.writer
    __boltffi_password_writer.writeString(password)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_signing_export_pkcs12(__boltffi_material_wire.directBuffer(), __boltffi_material_wire.size(), __boltffi_password_wire.directBuffer(), __boltffi_password_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readBytes()
    } finally {
        __boltffi_material_wire.close()
        __boltffi_password_wire.close()
    }
}

/**
 * The SHA-256 of a DER certificate as uppercase hex pairs joined by colons.
 */
fun certificateFingerprint(certificate: ByteArray): String {
    val __boltffi_certificate_wire = WireWriterPool.acquire(4 + certificate.size)
    val __boltffi_certificate_writer = __boltffi_certificate_wire.writer
    __boltffi_certificate_writer.writeBytes(certificate)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_sdk_native_signing_certificate_fingerprint(__boltffi_certificate_wire.directBuffer(), __boltffi_certificate_wire.size()) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readString()
    } finally {
        __boltffi_certificate_wire.close()
    }
}

/**
 * Encodes a selection for persistence in the SDK's serde schema.
 */
fun encodeSelection(selection: PatchSelection): String {
    val __boltffi_selection_wire = WireWriterPool.acquire(selection.wireSize())
    val __boltffi_selection_writer = __boltffi_selection_wire.writer
    selection.writeTo(__boltffi_selection_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_encode_selection(__boltffi_selection_wire.directBuffer(), __boltffi_selection_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readString()
    } finally {
        __boltffi_selection_wire.close()
    }
}

/**
 * Restores a persisted selection, rejecting incompatible input.
 */
fun decodeSelection(json: String): PatchSelection {
    val __boltffi_json_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(json))
    val __boltffi_json_writer = __boltffi_json_wire.writer
    __boltffi_json_writer.writeString(json)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_decode_selection(__boltffi_json_wire.directBuffer(), __boltffi_json_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return PatchSelection.fromReader(__boltffi_reader)
    } finally {
        __boltffi_json_wire.close()
    }
}

/**
 * Encodes a build record for persistence in the SDK's serde schema.
 */
fun encodeBuildRecord(record: BuildRecord): String {
    val __boltffi_record_wire = WireWriterPool.acquire(record.wireSize())
    val __boltffi_record_writer = __boltffi_record_wire.writer
    record.writeTo(__boltffi_record_writer)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_encode_build_record(__boltffi_record_wire.directBuffer(), __boltffi_record_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readString()
    } finally {
        __boltffi_record_wire.close()
    }
}

/**
 * Restores a persisted build record, rejecting incompatible input.
 */
fun decodeBuildRecord(json: String): BuildRecord {
    val __boltffi_json_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(json))
    val __boltffi_json_writer = __boltffi_json_wire.writer
    __boltffi_json_writer.writeString(json)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_decode_build_record(__boltffi_json_wire.directBuffer(), __boltffi_json_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return BuildRecord.fromReader(__boltffi_reader)
    } finally {
        __boltffi_json_wire.close()
    }
}

/**
 * Reads a published release index, `patches.json` or `manager.json`.
 */
fun decodeReleaseIndex(json: String): ReleaseIndex {
    val __boltffi_json_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(json))
    val __boltffi_json_writer = __boltffi_json_wire.writer
    __boltffi_json_writer.writeString(json)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_decode_release_index(__boltffi_json_wire.directBuffer(), __boltffi_json_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return ReleaseIndex.fromReader(__boltffi_reader)
    } finally {
        __boltffi_json_wire.close()
    }
}

/**
 * The newest release of `index` on `channel`, or none when it has none.
 */
fun latestRelease(index: ReleaseIndex, channel: ReleaseChannel): PublishedRelease? {
    val __boltffi_index_wire = WireWriterPool.acquire(index.wireSize())
    val __boltffi_index_writer = __boltffi_index_wire.writer
    index.writeTo(__boltffi_index_writer)
    try {
        val __boltffi_result = Native.boltffi_function_reseam_sdk_native_storage_latest_release(__boltffi_index_wire.directBuffer(), __boltffi_index_wire.size(), channel.value) ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readOptionalValue({ __boltffi_reader -> PublishedRelease.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_index_wire.close()
    }
}

/**
 * Encodes patch metadata for persistence in the SDK's serde schema.
 */
fun encodePatchMetadata(patches: List<PatchMetadata>): String {
    val __boltffi_patches_wire = WireWriterPool.acquire(4 + patches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size })
    val __boltffi_patches_writer = __boltffi_patches_wire.writer
    __boltffi_patches_writer.writeSequence(patches, patches.size, { __boltffi_patches_writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(__boltffi_patches_writer) })
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_encode_patch_metadata(__boltffi_patches_wire.directBuffer(), __boltffi_patches_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readString()
    } finally {
        __boltffi_patches_wire.close()
    }
}

/**
 * Restores persisted patch metadata, rejecting incompatible input.
 */
fun decodePatchMetadata(json: String): List<PatchMetadata> {
    val __boltffi_json_wire = WireWriterPool.acquire(4 + Utf8Codec.maxBytes(json))
    val __boltffi_json_writer = __boltffi_json_wire.writer
    __boltffi_json_writer.writeString(json)
    try {
        val __boltffi_result = try { Native.boltffi_function_reseam_sdk_native_storage_decode_patch_metadata(__boltffi_json_wire.directBuffer(), __boltffi_json_wire.size()) } catch (__boltffi_error: BoltFfiErrorBufferException) { run { val __boltffi_error_reader = WireReader(__boltffi_error.bytes); throw SdkError.fromReader(__boltffi_error_reader) } } ?: throw IllegalStateException("null buffer returned")
        val __boltffi_reader = WireReader(__boltffi_result)
        return __boltffi_reader.readSequence({ __boltffi_reader -> PatchMetadata.fromReader(__boltffi_reader) })
    } finally {
        __boltffi_json_wire.close()
    }
}