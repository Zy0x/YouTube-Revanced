@file:OptIn(kotlin.ExperimentalUnsignedTypes::class)

package app.reseam.patch.types

import app.reseam.patch.native.FfiException

internal object Utf8Codec {
    fun maxBytes(value: String): Int = value.length * 3
}

internal val <First, Second> Pair<First, Second>.field0: First get() = first
internal val <First, Second> Pair<First, Second>.field1: Second get() = second
internal val <First, Second, Third> Triple<First, Second, Third>.field0: First get() = first
internal val <First, Second, Third> Triple<First, Second, Third>.field1: Second get() = second
internal val <First, Second, Third> Triple<First, Second, Third>.field2: Third get() = third



internal object DirectVectorCodec {
    fun readBooleanArray(bytes: ByteArray): BooleanArray =
        BooleanArray(bytes.size) { index -> bytes[index] != 0.toByte() }

    fun readByteArray(bytes: ByteArray): ByteArray = bytes

    fun writeBooleanArray(values: BooleanArray): ByteArray =
        ByteArray(values.size) { index -> if (values[index]) 1.toByte() else 0.toByte() }

    fun writeByteArray(values: ByteArray): ByteArray = values

    fun <T> readRecordList(
        bytes: ByteArray,
        width: Int,
        read: (java.nio.ByteBuffer, Int) -> T
    ): List<T> {
        val count = elementCount(bytes, width)
        val buffer = nativeBuffer(bytes)
        return List(count) { index -> read(buffer, index * width) }
    }

    fun <T> writeRecordList(
        values: List<T>,
        width: Int,
        write: (T, java.nio.ByteBuffer, Int) -> Unit
    ): ByteArray {
        val bytes = ByteArray(values.size * width)
        val buffer = nativeBuffer(bytes)
        values.forEachIndexed { index, value -> write(value, buffer, index * width) }
        return bytes
    }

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

internal const val MAX_CACHED_WIRE_WRITER_BYTES: Int = 1024 * 1024

internal class WireWriterPoolState(private val cacheSize: Int = 4) {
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

internal class BorrowedWireWriter(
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

internal object WireWriterPool {
    private val state: ThreadLocal<WireWriterPoolState> =
        ThreadLocal.withInitial { WireWriterPoolState() }

    fun acquire(requiredCapacity: Int): BorrowedWireWriter {
        val poolState = state.get() ?: WireWriterPoolState().also { state.set(it) }
        return poolState.acquire(requiredCapacity)
    }
}

internal inline fun <K, V> Map<K, V>.wireSize(
    keySize: (K) -> Int,
    valueSize: (V) -> Int,
): Int = 4 + entries.sumOf { entry -> keySize(entry.key) + valueSize(entry.value) }

data class SimpleInsn(
    val opcode: UShort
) {
    internal fun wireSize(): Int {
        return 2
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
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
        buffer.putShort(offset, opcode.toShort())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 2
        internal fun fromReader(reader: WireReader): SimpleInsn {
            return SimpleInsn(
                reader.readU16()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): SimpleInsn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): SimpleInsn {
            return SimpleInsn(
                buffer.getShort(offset).toUShort()
            )
        }
    }
}


data class Reg1Insn(
    val opcode: UShort,
    val regA: UShort
) {
    internal fun wireSize(): Int {
        return 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.writeU16(regA)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putShort(offset + 2, regA.toShort())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 4
        internal fun fromReader(reader: WireReader): Reg1Insn {
            return Reg1Insn(
                reader.readU16(),
                reader.readU16()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Reg1Insn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): Reg1Insn {
            return Reg1Insn(
                buffer.getShort(offset).toUShort(),
                buffer.getShort(offset + 2).toUShort()
            )
        }
    }
}


data class Reg2Insn(
    val opcode: UShort,
    val regA: UShort,
    val regB: UShort
) {
    internal fun wireSize(): Int {
        return 6
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.writeU16(regA)
        writer.writeU16(regB)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putShort(offset + 2, regA.toShort())
        buffer.putShort(offset + 4, regB.toShort())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 6
        internal fun fromReader(reader: WireReader): Reg2Insn {
            return Reg2Insn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Reg2Insn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): Reg2Insn {
            return Reg2Insn(
                buffer.getShort(offset).toUShort(),
                buffer.getShort(offset + 2).toUShort(),
                buffer.getShort(offset + 4).toUShort()
            )
        }
    }
}


data class Reg3Insn(
    val opcode: UShort,
    val regA: UShort,
    val regB: UShort,
    val regC: UShort
) {
    internal fun wireSize(): Int {
        return 8
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.writeU16(regA)
        writer.writeU16(regB)
        writer.writeU16(regC)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putShort(offset + 2, regA.toShort())
        buffer.putShort(offset + 4, regB.toShort())
        buffer.putShort(offset + 6, regC.toShort())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 8
        internal fun fromReader(reader: WireReader): Reg3Insn {
            return Reg3Insn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.readU16()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Reg3Insn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): Reg3Insn {
            return Reg3Insn(
                buffer.getShort(offset).toUShort(),
                buffer.getShort(offset + 2).toUShort(),
                buffer.getShort(offset + 4).toUShort(),
                buffer.getShort(offset + 6).toUShort()
            )
        }
    }
}


data class RegLiteralInsn(
    val opcode: UShort,
    val regA: UShort,
    val regB: UShort,
    val literal: Long
) {
    internal fun wireSize(): Int {
        return 16
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.writeU16(regA)
        writer.writeU16(regB)
        writer.pad(2).writeI64(literal)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putShort(offset + 2, regA.toShort())
        buffer.putShort(offset + 4, regB.toShort())
        buffer.putLong(offset + 8, literal)
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 16
        internal fun fromReader(reader: WireReader): RegLiteralInsn {
            return RegLiteralInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.skip(2).readI64()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegLiteralInsn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): RegLiteralInsn {
            return RegLiteralInsn(
                buffer.getShort(offset).toUShort(),
                buffer.getShort(offset + 2).toUShort(),
                buffer.getShort(offset + 4).toUShort(),
                buffer.getLong(offset + 8)
            )
        }
    }
}


data class RegStringInsn(
    val opcode: UShort,
    val regA: UShort,
    val value: String
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 4 + Utf8Codec.maxBytes(this.value)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.regA)
        writer.writeString(this.value)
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
        internal fun fromReader(reader: WireReader): RegStringInsn {
            return RegStringInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegStringInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class RegTypeInsn(
    val opcode: UShort,
    val regA: UShort,
    val regB: UShort,
    val typeDescriptor: String
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 2 + 4 + Utf8Codec.maxBytes(this.typeDescriptor)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.regA)
        writer.writeU16(this.regB)
        writer.writeString(this.typeDescriptor)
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
        internal fun fromReader(reader: WireReader): RegTypeInsn {
            return RegTypeInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegTypeInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class RegFieldInsn(
    val opcode: UShort,
    val regA: UShort,
    val regB: UShort,
    val `field`: FieldRef
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 2 + this.`field`.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.regA)
        writer.writeU16(this.regB)
        this.`field`.writeTo(writer)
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
        internal fun fromReader(reader: WireReader): RegFieldInsn {
            return RegFieldInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                FieldRef.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegFieldInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class InvokeInsn(
    val opcode: UShort,
    val registers: UShortArray,
    val method: MethodRef
) {
    internal fun wireSize(): Int {
        return 2 + 4 + this.registers.size * 2 + this.method.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeUShortArray(this.registers)
        this.method.writeTo(writer)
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
        internal fun fromReader(reader: WireReader): InvokeInsn {
            return InvokeInsn(
                reader.readU16(),
                reader.readUShortArray(),
                MethodRef.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InvokeInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class InvokeRangeInsn(
    val opcode: UShort,
    val startReg: UShort,
    val regCount: UShort,
    val method: MethodRef
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 2 + this.method.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.startReg)
        writer.writeU16(this.regCount)
        this.method.writeTo(writer)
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
        internal fun fromReader(reader: WireReader): InvokeRangeInsn {
            return InvokeRangeInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                MethodRef.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InvokeRangeInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PolymorphicInsn(
    val opcode: UShort,
    val method: MethodRef,
    val proto: String,
    val registers: UShortArray
) {
    internal fun wireSize(): Int {
        return 2 + this.method.wireSize() + 4 + Utf8Codec.maxBytes(this.proto) + 4 + this.registers.size * 2
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        this.method.writeTo(writer)
        writer.writeString(this.proto)
        writer.writeUShortArray(this.registers)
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
        internal fun fromReader(reader: WireReader): PolymorphicInsn {
            return PolymorphicInsn(
                reader.readU16(),
                MethodRef.fromReader(reader),
                reader.readString(),
                reader.readUShortArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PolymorphicInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PolymorphicRangeInsn(
    val opcode: UShort,
    val method: MethodRef,
    val proto: String,
    val startReg: UShort,
    val regCount: UShort
) {
    internal fun wireSize(): Int {
        return 2 + this.method.wireSize() + 4 + Utf8Codec.maxBytes(this.proto) + 2 + 2
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        this.method.writeTo(writer)
        writer.writeString(this.proto)
        writer.writeU16(this.startReg)
        writer.writeU16(this.regCount)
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
        internal fun fromReader(reader: WireReader): PolymorphicRangeInsn {
            return PolymorphicRangeInsn(
                reader.readU16(),
                MethodRef.fromReader(reader),
                reader.readString(),
                reader.readU16(),
                reader.readU16()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PolymorphicRangeInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class CustomInsn(
    val opcode: UShort,
    val callSite: CallSiteRef,
    val registers: UShortArray
) {
    internal fun wireSize(): Int {
        return 2 + this.callSite.wireSize() + 4 + this.registers.size * 2
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        this.callSite.writeTo(writer)
        writer.writeUShortArray(this.registers)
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
        internal fun fromReader(reader: WireReader): CustomInsn {
            return CustomInsn(
                reader.readU16(),
                CallSiteRef.fromReader(reader),
                reader.readUShortArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CustomInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class CustomRangeInsn(
    val opcode: UShort,
    val callSite: CallSiteRef,
    val startReg: UShort,
    val regCount: UShort
) {
    internal fun wireSize(): Int {
        return 2 + this.callSite.wireSize() + 2 + 2
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        this.callSite.writeTo(writer)
        writer.writeU16(this.startReg)
        writer.writeU16(this.regCount)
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
        internal fun fromReader(reader: WireReader): CustomRangeInsn {
            return CustomRangeInsn(
                reader.readU16(),
                CallSiteRef.fromReader(reader),
                reader.readU16(),
                reader.readU16()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CustomRangeInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class RegHandleInsn(
    val opcode: UShort,
    val regA: UShort,
    val handle: HandleRef
) {
    internal fun wireSize(): Int {
        return 2 + 2 + this.handle.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.regA)
        this.handle.writeTo(writer)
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
        internal fun fromReader(reader: WireReader): RegHandleInsn {
            return RegHandleInsn(
                reader.readU16(),
                reader.readU16(),
                HandleRef.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegHandleInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class RegProtoInsn(
    val opcode: UShort,
    val regA: UShort,
    val proto: String
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 4 + Utf8Codec.maxBytes(this.proto)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.regA)
        writer.writeString(this.proto)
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
        internal fun fromReader(reader: WireReader): RegProtoInsn {
            return RegProtoInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegProtoInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class Branch0Insn(
    val opcode: UShort,
    val offset: Int
) {
    internal fun wireSize(): Int {
        return 8
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.pad(2).writeI32(offset)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putInt(offset + 4, offset)
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 8
        internal fun fromReader(reader: WireReader): Branch0Insn {
            return Branch0Insn(
                reader.readU16(),
                reader.skip(2).readI32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Branch0Insn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): Branch0Insn {
            return Branch0Insn(
                buffer.getShort(offset).toUShort(),
                buffer.getInt(offset + 4)
            )
        }
    }
}


data class BranchInsn(
    val opcode: UShort,
    val regA: UShort,
    val offset: Int
) {
    internal fun wireSize(): Int {
        return 8
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.writeU16(regA)
        writer.writeI32(offset)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putShort(offset + 2, regA.toShort())
        buffer.putInt(offset + 4, offset)
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 8
        internal fun fromReader(reader: WireReader): BranchInsn {
            return BranchInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readI32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): BranchInsn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): BranchInsn {
            return BranchInsn(
                buffer.getShort(offset).toUShort(),
                buffer.getShort(offset + 2).toUShort(),
                buffer.getInt(offset + 4)
            )
        }
    }
}


data class Branch2Insn(
    val opcode: UShort,
    val regA: UShort,
    val regB: UShort,
    val offset: Int
) {
    internal fun wireSize(): Int {
        return 12
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(opcode)
        writer.writeU16(regA)
        writer.writeU16(regB)
        writer.pad(2).writeI32(offset)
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
        buffer.putShort(offset, opcode.toShort())
        buffer.putShort(offset + 2, regA.toShort())
        buffer.putShort(offset + 4, regB.toShort())
        buffer.putInt(offset + 8, offset)
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 12
        internal fun fromReader(reader: WireReader): Branch2Insn {
            return Branch2Insn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.skip(2).readI32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): Branch2Insn {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): Branch2Insn {
            return Branch2Insn(
                buffer.getShort(offset).toUShort(),
                buffer.getShort(offset + 2).toUShort(),
                buffer.getShort(offset + 4).toUShort(),
                buffer.getInt(offset + 8)
            )
        }
    }
}


data class FilledArrayInsn(
    val opcode: UShort,
    val registers: UShortArray,
    val typeDescriptor: String
) {
    internal fun wireSize(): Int {
        return 2 + 4 + this.registers.size * 2 + 4 + Utf8Codec.maxBytes(this.typeDescriptor)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeUShortArray(this.registers)
        writer.writeString(this.typeDescriptor)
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
        internal fun fromReader(reader: WireReader): FilledArrayInsn {
            return FilledArrayInsn(
                reader.readU16(),
                reader.readUShortArray(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FilledArrayInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class FilledArrayRangeInsn(
    val opcode: UShort,
    val startReg: UShort,
    val regCount: UShort,
    val typeDescriptor: String
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 2 + 4 + Utf8Codec.maxBytes(this.typeDescriptor)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.opcode)
        writer.writeU16(this.startReg)
        writer.writeU16(this.regCount)
        writer.writeString(this.typeDescriptor)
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
        internal fun fromReader(reader: WireReader): FilledArrayRangeInsn {
            return FilledArrayRangeInsn(
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FilledArrayRangeInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PackedSwitchInsn(
    val firstKey: Int,
    val targets: IntArray
) {
    internal fun wireSize(): Int {
        return 4 + 4 + this.targets.size * 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeI32(this.firstKey)
        writer.writeIntArray(this.targets)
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
        internal fun fromReader(reader: WireReader): PackedSwitchInsn {
            return PackedSwitchInsn(
                reader.readI32(),
                reader.readIntArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PackedSwitchInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class SparseSwitchInsn(
    val keys: IntArray,
    val targets: IntArray
) {
    internal fun wireSize(): Int {
        return 4 + this.keys.size * 4 + 4 + this.targets.size * 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeIntArray(this.keys)
        writer.writeIntArray(this.targets)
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
        internal fun fromReader(reader: WireReader): SparseSwitchInsn {
            return SparseSwitchInsn(
                reader.readIntArray(),
                reader.readIntArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): SparseSwitchInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class FillArrayInsn(
    val elementWidth: UShort,
    val `data`: ByteArray
) {
    internal fun wireSize(): Int {
        return 2 + 4 + this.`data`.size
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.elementWidth)
        writer.writeBytes(this.`data`)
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
        internal fun fromReader(reader: WireReader): FillArrayInsn {
            return FillArrayInsn(
                reader.readU16(),
                reader.readBytes()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FillArrayInsn {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * How an edit moved a method's code: where each original instruction went and, when the frame
 * grew, by how many registers it moved those at or above `register_base`.
 */
internal data class MethodEdit(
    val registerBase: UShort,
    val registerShift: UShort,
    val starts: UIntArray,
    val instructions: UIntArray,
    val ends: UIntArray
) {
    internal fun wireSize(): Int {
        return 2 + 2 + 4 + this.starts.size * 4 + 4 + this.instructions.size * 4 + 4 + this.ends.size * 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU16(this.registerBase)
        writer.writeU16(this.registerShift)
        writer.writeUIntArray(this.starts)
        writer.writeUIntArray(this.instructions)
        writer.writeUIntArray(this.ends)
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
        internal fun fromReader(reader: WireReader): MethodEdit {
            return MethodEdit(
                reader.readU16(),
                reader.readU16(),
                reader.readUIntArray(),
                reader.readUIntArray(),
                reader.readUIntArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MethodEdit {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal data class CodeOperand(
    val register: CodeRegister,
    val typeDescriptor: String
) {
    internal fun wireSize(): Int {
        return this.register.wireSize() + 4 + Utf8Codec.maxBytes(this.typeDescriptor)
    }

    internal fun writeTo(writer: WireWriter) {
        this.register.writeTo(writer)
        writer.writeString(this.typeDescriptor)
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
        internal fun fromReader(reader: WireReader): CodeOperand {
            return CodeOperand(
                CodeRegister.fromReader(reader),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CodeOperand {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * An instruction of emitted code. Its own registers are placeholders: its register operands,
 * in encoding order, are `operands`, and a call's are its arguments. A branch goes to the
 * label `target`.
 */
internal data class CodeInstruction(
    val template: Instruction,
    val operands: List<CodeOperand>,
    val target: UInt? = null
) {
    internal fun wireSize(): Int {
        return this.template.wireSize() + 4 + this.operands.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1 + (this.target?.let { __boltffi_value_0 -> 4 } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        this.template.writeTo(writer)
        writer.writeSequence(this.operands, this.operands.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeOptionalValue(this.target, { writer, __boltffi_value_0 -> writer.writeU32(__boltffi_value_0) })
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
        internal fun fromReader(reader: WireReader): CodeInstruction {
            return CodeInstruction(
                Instruction.fromReader(reader),
                reader.readSequence({ reader -> CodeOperand.fromReader(reader) }),
                reader.readOptionalValue({ reader -> reader.readU32() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CodeInstruction {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class MethodInfo(
    val classDescriptor: String,
    val methodName: String,
    val proto: String,
    val accessFlags: UInt,
    val dexIndex: UInt,
    val registerCount: UShort,
    val insSize: UShort,
    val outsSize: UShort,
    val instructionCount: UInt
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.classDescriptor) + 4 + Utf8Codec.maxBytes(this.methodName) + 4 + Utf8Codec.maxBytes(this.proto) + 4 + 4 + 2 + 2 + 2 + 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.classDescriptor)
        writer.writeString(this.methodName)
        writer.writeString(this.proto)
        writer.writeU32(this.accessFlags)
        writer.writeU32(this.dexIndex)
        writer.writeU16(this.registerCount)
        writer.writeU16(this.insSize)
        writer.writeU16(this.outsSize)
        writer.writeU32(this.instructionCount)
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
        internal fun fromReader(reader: WireReader): MethodInfo {
            return MethodInfo(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readU32(),
                reader.readU32(),
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MethodInfo {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class AppPosition(
    val dex: UInt,
    val classDef: UInt,
    val member: UInt
) {
    internal fun wireSize(): Int {
        return 12
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU32(dex)
        writer.writeU32(classDef)
        writer.writeU32(member)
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
        buffer.putInt(offset, dex.toInt())
        buffer.putInt(offset + 4, classDef.toInt())
        buffer.putInt(offset + 8, member.toInt())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 12
        internal fun fromReader(reader: WireReader): AppPosition {
            return AppPosition(
                reader.readU32(),
                reader.readU32(),
                reader.readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): AppPosition {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): AppPosition {
            return AppPosition(
                buffer.getInt(offset).toUInt(),
                buffer.getInt(offset + 4).toUInt(),
                buffer.getInt(offset + 8).toUInt()
            )
        }
    }
}


data class ClassInfo(
    val descriptor: String,
    val accessFlags: UInt,
    val superclass: String? = null,
    val interfaces: List<String>,
    val sourceFile: String? = null,
    val dexIndex: UInt,
    val directMethodCount: UInt,
    val virtualMethodCount: UInt,
    val staticFieldCount: UInt,
    val instanceFieldCount: UInt
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.descriptor) + 4 + 1 + (this.superclass?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 4 + this.interfaces.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 1 + (this.sourceFile?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 4 + 4 + 4 + 4 + 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.descriptor)
        writer.writeU32(this.accessFlags)
        writer.writeOptionalValue(this.superclass, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeSequence(this.interfaces, this.interfaces.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.sourceFile, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeU32(this.dexIndex)
        writer.writeU32(this.directMethodCount)
        writer.writeU32(this.virtualMethodCount)
        writer.writeU32(this.staticFieldCount)
        writer.writeU32(this.instanceFieldCount)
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
        internal fun fromReader(reader: WireReader): ClassInfo {
            return ClassInfo(
                reader.readString(),
                reader.readU32(),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readU32(),
                reader.readU32(),
                reader.readU32(),
                reader.readU32(),
                reader.readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ClassInfo {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class FieldInfo(
    val classDescriptor: String,
    val name: String,
    val fieldType: String,
    val accessFlags: UInt,
    val initialValue: EncodedVal? = null
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.classDescriptor) + 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.fieldType) + 4 + 1 + (this.initialValue?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.classDescriptor)
        writer.writeString(this.name)
        writer.writeString(this.fieldType)
        writer.writeU32(this.accessFlags)
        writer.writeOptionalValue(this.initialValue, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): FieldInfo {
            return FieldInfo(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readU32(),
                reader.readOptionalValue({ reader -> EncodedVal.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FieldInfo {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal data class InstructionHit(
    val method: UInt,
    val index: UInt
) {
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
        buffer.putInt(offset, method.toInt())
        buffer.putInt(offset + 4, index.toInt())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 8

        internal fun fromByteArray(bytes: ByteArray): InstructionHit {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): InstructionHit {
            return InstructionHit(
                buffer.getInt(offset).toUInt(),
                buffer.getInt(offset + 4).toUInt()
            )
        }
    }
}


/**
 * A method reference to match. Unset parts match anything; each required parameter
 * appears somewhere in the parameter list, and the owner is assignable to each type in
 * `owner_assignable_to`.
 */
internal data class MethodPattern(
    val owner: String? = null,
    val name: String? = null,
    val returnType: String? = null,
    val parameters: List<String>? = null,
    val requiredParameters: List<String>,
    val parameterCount: UInt? = null,
    val ownerAssignableTo: List<String>
) {
    internal fun wireSize(): Int {
        return 1 + (this.owner?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.name?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.returnType?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.parameters?.let { __boltffi_value_0 -> 4 + __boltffi_value_0.sumOf { __boltffi_value_1 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_1); __boltffi_size } } ?: 0) + 4 + this.requiredParameters.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size } + 1 + (this.parameterCount?.let { __boltffi_value_0 -> 4 } ?: 0) + 4 + this.ownerAssignableTo.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = 4 + Utf8Codec.maxBytes(__boltffi_value_0); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.owner, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.name, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.returnType, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.parameters, { writer, __boltffi_value_0 -> writer.writeSequence(__boltffi_value_0, __boltffi_value_0.size, { writer, __boltffi_value_1 -> writer.writeString(__boltffi_value_1) }) })
        writer.writeSequence(this.requiredParameters, this.requiredParameters.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.parameterCount, { writer, __boltffi_value_0 -> writer.writeU32(__boltffi_value_0) })
        writer.writeSequence(this.ownerAssignableTo, this.ownerAssignableTo.size, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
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
        internal fun fromReader(reader: WireReader): MethodPattern {
            return MethodPattern(
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readSequence({ reader -> reader.readString() }) }),
                reader.readSequence({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readU32() }),
                reader.readSequence({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MethodPattern {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A field reference to match. Unset parts match anything.
 */
internal data class FieldPattern(
    val owner: String? = null,
    val name: String? = null,
    val fieldType: String? = null
) {
    internal fun wireSize(): Int {
        return 1 + (this.owner?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.name?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0) + 1 + (this.fieldType?.let { __boltffi_value_0 -> 4 + Utf8Codec.maxBytes(__boltffi_value_0) } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.owner, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.name, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
        writer.writeOptionalValue(this.fieldType, { writer, __boltffi_value_0 -> writer.writeString(__boltffi_value_0) })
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
        internal fun fromReader(reader: WireReader): FieldPattern {
            return FieldPattern(
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() }),
                reader.readOptionalValue({ reader -> reader.readString() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FieldPattern {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal data class RegisterWriters(
    val indices: UIntArray,
    val fromEntry: Boolean
) {
    internal fun wireSize(): Int {
        return 4 + this.indices.size * 4 + 1
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeUIntArray(this.indices)
        writer.writeBool(this.fromEntry)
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
        internal fun fromReader(reader: WireReader): RegisterWriters {
            return RegisterWriters(
                reader.readUIntArray(),
                reader.readBool()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RegisterWriters {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal data class InstructionJumps(
    val fallsThrough: UInt?,
    val branch: UInt?,
    val caseKeys: IntArray,
    val caseTargets: UIntArray
) {
    internal fun wireSize(): Int {
        return 1 + (this.fallsThrough?.let { __boltffi_value_0 -> 4 } ?: 0) + 1 + (this.branch?.let { __boltffi_value_0 -> 4 } ?: 0) + 4 + this.caseKeys.size * 4 + 4 + this.caseTargets.size * 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.fallsThrough, { writer, __boltffi_value_0 -> writer.writeU32(__boltffi_value_0) })
        writer.writeOptionalValue(this.branch, { writer, __boltffi_value_0 -> writer.writeU32(__boltffi_value_0) })
        writer.writeIntArray(this.caseKeys)
        writer.writeUIntArray(this.caseTargets)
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
        internal fun fromReader(reader: WireReader): InstructionJumps {
            return InstructionJumps(
                reader.readOptionalValue({ reader -> reader.readU32() }),
                reader.readOptionalValue({ reader -> reader.readU32() }),
                reader.readIntArray(),
                reader.readUIntArray()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): InstructionJumps {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class NewMethod(
    val name: String,
    val proto: String,
    val accessFlags: UInt,
    val registersSize: UShort,
    val insSize: UShort,
    val outsSize: UShort,
    val instructions: List<Instruction>,
    val tries: List<TryItem>,
    val catchHandlers: List<CatchHandler>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.proto) + 4 + 2 + 2 + 2 + 4 + this.instructions.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 4 + this.tries.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 4 + this.catchHandlers.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.proto)
        writer.writeU32(this.accessFlags)
        writer.writeU16(this.registersSize)
        writer.writeU16(this.insSize)
        writer.writeU16(this.outsSize)
        writer.writeSequence(this.instructions, this.instructions.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.tries, this.tries.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeSequence(this.catchHandlers, this.catchHandlers.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): NewMethod {
            return NewMethod(
                reader.readString(),
                reader.readString(),
                reader.readU32(),
                reader.readU16(),
                reader.readU16(),
                reader.readU16(),
                reader.readSequence({ reader -> Instruction.fromReader(reader) }),
                reader.readSequence({ reader -> TryItem.fromReader(reader) }),
                reader.readSequence({ reader -> CatchHandler.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): NewMethod {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class TryItem(
    val startAddr: UInt,
    val insnCount: UShort,
    val handlerIdx: UInt
) {
    internal fun wireSize(): Int {
        return 12
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU32(startAddr)
        writer.writeU16(insnCount)
        writer.pad(2).writeU32(handlerIdx)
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
        buffer.putInt(offset, startAddr.toInt())
        buffer.putShort(offset + 4, insnCount.toShort())
        buffer.putInt(offset + 8, handlerIdx.toInt())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 12
        internal fun fromReader(reader: WireReader): TryItem {
            return TryItem(
                reader.readU32(),
                reader.readU16(),
                reader.skip(2).readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): TryItem {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): TryItem {
            return TryItem(
                buffer.getInt(offset).toUInt(),
                buffer.getShort(offset + 4).toUShort(),
                buffer.getInt(offset + 8).toUInt()
            )
        }
    }
}


data class CatchHandler(
    val typedCatches: List<TypedCatch>,
    val catchAllAddr: UInt? = null
) {
    internal fun wireSize(): Int {
        return 4 + this.typedCatches.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size } + 1 + (this.catchAllAddr?.let { __boltffi_value_0 -> 4 } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.typedCatches, this.typedCatches.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeOptionalValue(this.catchAllAddr, { writer, __boltffi_value_0 -> writer.writeU32(__boltffi_value_0) })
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
        internal fun fromReader(reader: WireReader): CatchHandler {
            return CatchHandler(
                reader.readSequence({ reader -> TypedCatch.fromReader(reader) }),
                reader.readOptionalValue({ reader -> reader.readU32() })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CatchHandler {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class TypedCatch(
    val exceptionType: String,
    val addr: UInt
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.exceptionType) + 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.exceptionType)
        writer.writeU32(this.addr)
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
        internal fun fromReader(reader: WireReader): TypedCatch {
            return TypedCatch(
                reader.readString(),
                reader.readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): TypedCatch {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class NewField(
    val name: String,
    val fieldType: String,
    val accessFlags: UInt,
    val initialValue: EncodedVal? = null
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.fieldType) + 4 + 1 + (this.initialValue?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.fieldType)
        writer.writeU32(this.accessFlags)
        writer.writeOptionalValue(this.initialValue, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): NewField {
            return NewField(
                reader.readString(),
                reader.readString(),
                reader.readU32(),
                reader.readOptionalValue({ reader -> EncodedVal.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): NewField {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class AnnotationValue(
    val annotationType: String,
    val elements: List<AnnotationElement>
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.annotationType) + 4 + this.elements.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.annotationType)
        writer.writeSequence(this.elements, this.elements.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): AnnotationValue {
            return AnnotationValue(
                reader.readString(),
                reader.readSequence({ reader -> AnnotationElement.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): AnnotationValue {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class PoolOrigin(
    val dexIndex: UInt,
    val index: UInt
) {
    internal fun wireSize(): Int {
        return 8
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU32(dexIndex)
        writer.writeU32(index)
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
        buffer.putInt(offset, dexIndex.toInt())
        buffer.putInt(offset + 4, index.toInt())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 8
        internal fun fromReader(reader: WireReader): PoolOrigin {
            return PoolOrigin(
                reader.readU32(),
                reader.readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): PoolOrigin {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): PoolOrigin {
            return PoolOrigin(
                buffer.getInt(offset).toUInt(),
                buffer.getInt(offset + 4).toUInt()
            )
        }
    }
}


data class FieldHandleRef(
    val origin: PoolOrigin? = null,
    val kind: UShort,
    val `field`: FieldRef
) {
    internal fun wireSize(): Int {
        return 1 + (this.origin?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 2 + this.`field`.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.origin, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeU16(this.kind)
        this.`field`.writeTo(writer)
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
        internal fun fromReader(reader: WireReader): FieldHandleRef {
            return FieldHandleRef(
                reader.readOptionalValue({ reader -> PoolOrigin.fromReader(reader) }),
                reader.readU16(),
                FieldRef.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FieldHandleRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class MethodHandleRef(
    val origin: PoolOrigin? = null,
    val kind: UShort,
    val method: MethodRef
) {
    internal fun wireSize(): Int {
        return 1 + (this.origin?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + 2 + this.method.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.origin, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        writer.writeU16(this.kind)
        this.method.writeTo(writer)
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
        internal fun fromReader(reader: WireReader): MethodHandleRef {
            return MethodHandleRef(
                reader.readOptionalValue({ reader -> PoolOrigin.fromReader(reader) }),
                reader.readU16(),
                MethodRef.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MethodHandleRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class CallSiteRef(
    val origin: PoolOrigin? = null,
    val bootstrap: HandleRef,
    val name: String,
    val proto: String,
    val arguments: List<EncodedVal>
) {
    internal fun wireSize(): Int {
        return 1 + (this.origin?.let { __boltffi_value_0 -> __boltffi_value_0.wireSize() } ?: 0) + this.bootstrap.wireSize() + 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.proto) + 4 + this.arguments.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeOptionalValue(this.origin, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        this.bootstrap.writeTo(writer)
        writer.writeString(this.name)
        writer.writeString(this.proto)
        writer.writeSequence(this.arguments, this.arguments.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): CallSiteRef {
            return CallSiteRef(
                reader.readOptionalValue({ reader -> PoolOrigin.fromReader(reader) }),
                HandleRef.fromReader(reader),
                reader.readString(),
                reader.readString(),
                reader.readSequence({ reader -> EncodedVal.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): CallSiteRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class AnnotationItem(
    val visibility: UByte,
    val annotationType: String,
    val elements: List<AnnotationElement>
) {
    internal fun wireSize(): Int {
        return 1 + 4 + Utf8Codec.maxBytes(this.annotationType) + 4 + this.elements.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU8(this.visibility)
        writer.writeString(this.annotationType)
        writer.writeSequence(this.elements, this.elements.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): AnnotationItem {
            return AnnotationItem(
                reader.readU8(),
                reader.readString(),
                reader.readSequence({ reader -> AnnotationElement.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): AnnotationItem {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class AnnotationElement(
    val name: String,
    val value: EncodedVal
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + this.value.wireSize()
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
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
        internal fun fromReader(reader: WireReader): AnnotationElement {
            return AnnotationElement(
                reader.readString(),
                EncodedVal.fromReader(reader)
            )
        }

        internal fun fromByteArray(bytes: ByteArray): AnnotationElement {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class ResourceRef(
    val resId: UInt,
    val keyName: String
) {
    internal fun wireSize(): Int {
        return 4 + 4 + Utf8Codec.maxBytes(this.keyName)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU32(this.resId)
        writer.writeString(this.keyName)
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
        internal fun fromReader(reader: WireReader): ResourceRef {
            return ResourceRef(
                reader.readU32(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ResourceRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal data class ResourceScalar(
    val kind: UByte,
    val `data`: UInt
) {
    internal fun wireSize(): Int {
        return 8
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeU8(kind)
        writer.pad(3).writeU32(`data`)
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
        buffer.put(offset, kind.toByte())
        buffer.putInt(offset + 4, `data`.toInt())
    }

    companion object {
        internal const val STRUCT_SIZE: Int = 8
        internal fun fromReader(reader: WireReader): ResourceScalar {
            return ResourceScalar(
                reader.readU8(),
                reader.skip(3).readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ResourceScalar {
            require(bytes.size == STRUCT_SIZE)
            val buffer = java.nio.ByteBuffer
                .wrap(bytes)
                .order(java.nio.ByteOrder.nativeOrder())
            return fromBuffer(buffer, 0)
        }

        internal fun fromBuffer(buffer: java.nio.ByteBuffer, offset: Int): ResourceScalar {
            return ResourceScalar(
                buffer.`get`(offset).toUByte(),
                buffer.getInt(offset + 4).toUInt()
            )
        }
    }
}


data class ConfigFile(
    val qualifiers: String,
    val path: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.qualifiers) + 4 + Utf8Codec.maxBytes(this.path)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.qualifiers)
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
        internal fun fromReader(reader: WireReader): ConfigFile {
            return ConfigFile(
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): ConfigFile {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class StyleItem(
    val name: String,
    val value: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.value)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.value)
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
        internal fun fromReader(reader: WireReader): StyleItem {
            return StyleItem(
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): StyleItem {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class MethodRef(
    val definingClass: String,
    val name: String,
    val proto: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.definingClass) + 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.proto)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.definingClass)
        writer.writeString(this.name)
        writer.writeString(this.proto)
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
        internal fun fromReader(reader: WireReader): MethodRef {
            return MethodRef(
                reader.readString(),
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): MethodRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class FieldRef(
    val definingClass: String,
    val name: String,
    val fieldType: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.definingClass) + 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.fieldType)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.definingClass)
        writer.writeString(this.name)
        writer.writeString(this.fieldType)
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
        internal fun fromReader(reader: WireReader): FieldRef {
            return FieldRef(
                reader.readString(),
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): FieldRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * An app module a JavaScript extension imports: its specifier, and the handle of an app function
 * the Metro module's factory creates, or of the factory itself.
 */
data class HermesImport(
    val specifier: String,
    val module: UInt
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.specifier) + 4
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.specifier)
        writer.writeU32(this.module)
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
        internal fun fromReader(reader: WireReader): HermesImport {
            return HermesImport(
                reader.readString(),
                reader.readU32()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): HermesImport {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * The code of a hook: blocks of statements, the first being the hook's body.
 */
data class HermesCode(
    val blocks: List<HermesBlock>
) {
    internal fun wireSize(): Int {
        return 4 + this.blocks.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.blocks, this.blocks.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): HermesCode {
            return HermesCode(
                reader.readSequence({ reader -> HermesBlock.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): HermesCode {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


data class HermesBlock(
    val statements: List<HermesStatement>
) {
    internal fun wireSize(): Int {
        return 4 + this.statements.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeSequence(this.statements, this.statements.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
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
        internal fun fromReader(reader: WireReader): HermesBlock {
            return HermesBlock(
                reader.readSequence({ reader -> HermesStatement.fromReader(reader) })
            )
        }

        internal fun fromByteArray(bytes: ByteArray): HermesBlock {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * The bundle whose patch is running and the engine running it.
 */
data class RunningBundleInfo(
    val name: String,
    /**
     * Empty for a development build.
     */
    val version: String,
    /**
     * Empty when the manifest names none.
     */
    val license: String,
    val engine: String
) {
    internal fun wireSize(): Int {
        return 4 + Utf8Codec.maxBytes(this.name) + 4 + Utf8Codec.maxBytes(this.version) + 4 + Utf8Codec.maxBytes(this.license) + 4 + Utf8Codec.maxBytes(this.engine)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeString(this.name)
        writer.writeString(this.version)
        writer.writeString(this.license)
        writer.writeString(this.engine)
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
        internal fun fromReader(reader: WireReader): RunningBundleInfo {
            return RunningBundleInfo(
                reader.readString(),
                reader.readString(),
                reader.readString(),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): RunningBundleInfo {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A byte pattern in the code of the library's copy for `abi`, such as `"1f 20 ?? d5"`.
 */
data class NativeBytes(
    val abi: NativeLibraryAbi,
    val pattern: String
) {
    internal fun wireSize(): Int {
        return 4 + 4 + Utf8Codec.maxBytes(this.pattern)
    }

    internal fun writeTo(writer: WireWriter) {
        writer.writeI32(this.abi.value)
        writer.writeString(this.pattern)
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
        internal fun fromReader(reader: WireReader): NativeBytes {
            return NativeBytes(
                NativeLibraryAbi.fromValue(reader.readI32()),
                reader.readString()
            )
        }

        internal fun fromByteArray(bytes: ByteArray): NativeBytes {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * How an injected file is stored in the APK.
 */
enum class FileCompression(val value: Int) {
    DEFLATED(0),
    /**
     * Uncompressed, for entries Android maps from the APK directly.
     */
    STORED(1);

    companion object {
        fun fromValue(value: Int): FileCompression =
            entries.first { it.value == value }
    }
}


/**
 * Whether a cloned element takes its children along.
 */
enum class CloneDepth(val value: Int) {
    SHALLOW(0),
    DEEP(1);

    companion object {
        fun fromValue(value: Int): CloneDepth =
            entries.first { it.value == value }
    }
}


sealed class Instruction {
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


    data class Simple(
        val field0: app.reseam.patch.types.SimpleInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Reg1(
        val field0: app.reseam.patch.types.Reg1Insn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Reg2(
        val field0: app.reseam.patch.types.Reg2Insn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Reg3(
        val field0: app.reseam.patch.types.Reg3Insn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class RegLiteral(
        val field0: app.reseam.patch.types.RegLiteralInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class RegString(
        val field0: app.reseam.patch.types.RegStringInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class RegType(
        val field0: app.reseam.patch.types.RegTypeInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(6.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class RegField(
        val field0: app.reseam.patch.types.RegFieldInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(7.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Invoke(
        val field0: app.reseam.patch.types.InvokeInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(8.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class InvokeRange(
        val field0: app.reseam.patch.types.InvokeRangeInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(9.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Polymorphic(
        val field0: app.reseam.patch.types.PolymorphicInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(10.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class PolymorphicRange(
        val field0: app.reseam.patch.types.PolymorphicRangeInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(11.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Custom(
        val field0: app.reseam.patch.types.CustomInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(12.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class CustomRange(
        val field0: app.reseam.patch.types.CustomRangeInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(13.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class RegHandle(
        val field0: app.reseam.patch.types.RegHandleInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(14.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class RegProto(
        val field0: app.reseam.patch.types.RegProtoInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(15.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Branch0(
        val field0: app.reseam.patch.types.Branch0Insn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(16.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Branch(
        val field0: app.reseam.patch.types.BranchInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(17.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Branch2(
        val field0: app.reseam.patch.types.Branch2Insn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(18.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class FilledArray(
        val field0: app.reseam.patch.types.FilledArrayInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(19.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class FilledArrayRange(
        val field0: app.reseam.patch.types.FilledArrayRangeInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(20.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class PackedSwitchData(
        val field0: app.reseam.patch.types.PackedSwitchInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(21.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class SparseSwitchData(
        val field0: app.reseam.patch.types.SparseSwitchInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(22.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class FillArrayData(
        val field0: app.reseam.patch.types.FillArrayInsn
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(23.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Raw(
        val field0: ByteArray
    ) : Instruction() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.field0.size
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(24.toUInt())
            writer.writeBytes(this.field0)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): Instruction {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Simple(app.reseam.patch.types.SimpleInsn.fromReader(reader))
                1.toUInt() -> Reg1(app.reseam.patch.types.Reg1Insn.fromReader(reader))
                2.toUInt() -> Reg2(app.reseam.patch.types.Reg2Insn.fromReader(reader))
                3.toUInt() -> Reg3(app.reseam.patch.types.Reg3Insn.fromReader(reader))
                4.toUInt() -> RegLiteral(app.reseam.patch.types.RegLiteralInsn.fromReader(reader))
                5.toUInt() -> RegString(app.reseam.patch.types.RegStringInsn.fromReader(reader))
                6.toUInt() -> RegType(app.reseam.patch.types.RegTypeInsn.fromReader(reader))
                7.toUInt() -> RegField(app.reseam.patch.types.RegFieldInsn.fromReader(reader))
                8.toUInt() -> Invoke(app.reseam.patch.types.InvokeInsn.fromReader(reader))
                9.toUInt() -> InvokeRange(app.reseam.patch.types.InvokeRangeInsn.fromReader(reader))
                10.toUInt() -> Polymorphic(app.reseam.patch.types.PolymorphicInsn.fromReader(reader))
                11.toUInt() -> PolymorphicRange(app.reseam.patch.types.PolymorphicRangeInsn.fromReader(reader))
                12.toUInt() -> Custom(app.reseam.patch.types.CustomInsn.fromReader(reader))
                13.toUInt() -> CustomRange(app.reseam.patch.types.CustomRangeInsn.fromReader(reader))
                14.toUInt() -> RegHandle(app.reseam.patch.types.RegHandleInsn.fromReader(reader))
                15.toUInt() -> RegProto(app.reseam.patch.types.RegProtoInsn.fromReader(reader))
                16.toUInt() -> Branch0(app.reseam.patch.types.Branch0Insn.fromReader(reader))
                17.toUInt() -> Branch(app.reseam.patch.types.BranchInsn.fromReader(reader))
                18.toUInt() -> Branch2(app.reseam.patch.types.Branch2Insn.fromReader(reader))
                19.toUInt() -> FilledArray(app.reseam.patch.types.FilledArrayInsn.fromReader(reader))
                20.toUInt() -> FilledArrayRange(app.reseam.patch.types.FilledArrayRangeInsn.fromReader(reader))
                21.toUInt() -> PackedSwitchData(app.reseam.patch.types.PackedSwitchInsn.fromReader(reader))
                22.toUInt() -> SparseSwitchData(app.reseam.patch.types.SparseSwitchInsn.fromReader(reader))
                23.toUInt() -> FillArrayData(app.reseam.patch.types.FillArrayInsn.fromReader(reader))
                24.toUInt() -> Raw(reader.readBytes())
                else -> throw IllegalArgumentException("unknown Instruction tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): Instruction {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Where an operand of emitted code lives.
 */
internal sealed class CodeRegister {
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
     * A value the code computes, in a register the engine chooses.
     */
    data class Temporary(
        val field0: UInt
    ) : CodeRegister() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeU32(this.field0)
        }
    }
    /**
     * A register of the method as it is now.
     */
    data class Fixed(
        val field0: UShort
    ) : CodeRegister() {
        internal override fun wireSize(): Int {
            return 4 + 2
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeU16(this.field0)
        }
    }
    /**
     * The incoming register word at this offset, as the method was entered.
     */
    data class Parameter(
        val field0: UShort
    ) : CodeRegister() {
        internal override fun wireSize(): Int {
            return 4 + 2
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeU16(this.field0)
        }
    }
    /**
     * The value the return the code runs before returns.
     */
    object Returned : CodeRegister() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): CodeRegister {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Temporary(reader.readU32())
                1.toUInt() -> Fixed(reader.readU16())
                2.toUInt() -> Parameter(reader.readU16())
                3.toUInt() -> Returned
                else -> throw IllegalArgumentException("unknown CodeRegister tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): CodeRegister {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal sealed class CodeStep {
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


    data class Label(
        val field0: UInt
    ) : CodeStep() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeU32(this.field0)
        }
    }
    data class Instruction(
        val field0: app.reseam.patch.types.CodeInstruction
    ) : CodeStep() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Jump(
        val field0: UInt
    ) : CodeStep() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeU32(this.field0)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): CodeStep {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Label(reader.readU32())
                1.toUInt() -> Instruction(app.reseam.patch.types.CodeInstruction.fromReader(reader))
                2.toUInt() -> Jump(reader.readU32())
                else -> throw IllegalArgumentException("unknown CodeStep tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): CodeStep {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Where emitted code goes in its method.
 */
internal sealed class CodePlacement {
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
     * Before the instruction at this index; branches to it skip the code.
     */
    data class Before(
        val field0: UInt
    ) : CodePlacement() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeU32(this.field0)
        }
    }
    /**
     * Before the instruction at this index, on every path to it.
     */
    data class OnEveryPath(
        val field0: UInt
    ) : CodePlacement() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeU32(this.field0)
        }
    }
    /**
     * Before each return, reading parameters as the method was entered.
     */
    object BeforeReturns : CodePlacement() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
        }
    }
    /**
     * As the whole body.
     */
    object Body : CodePlacement() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): CodePlacement {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Before(reader.readU32())
                1.toUInt() -> OnEveryPath(reader.readU32())
                2.toUInt() -> BeforeReturns
                3.toUInt() -> Body
                else -> throw IllegalArgumentException("unknown CodePlacement tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): CodePlacement {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


internal sealed class CodeEdit {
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


    data class Grow(
        val field0: app.reseam.patch.types.MethodEdit
    ) : CodeEdit() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Insert(
        val field0: app.reseam.patch.types.MethodEdit
    ) : CodeEdit() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.field0.writeTo(writer)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): CodeEdit {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Grow(app.reseam.patch.types.MethodEdit.fromReader(reader))
                1.toUInt() -> Insert(app.reseam.patch.types.MethodEdit.fromReader(reader))
                else -> throw IllegalArgumentException("unknown CodeEdit tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): CodeEdit {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class EncodedVal {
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


    object Null : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    data class BoolVal(
        val field0: Boolean
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 1
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeBool(this.field0)
        }
    }
    data class ByteVal(
        val field0: Byte
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 1
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeI8(this.field0)
        }
    }
    data class ShortVal(
        val field0: Short
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 2
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeI16(this.field0)
        }
    }
    data class CharVal(
        val field0: UShort
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 2
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
            writer.writeU16(this.field0)
        }
    }
    data class IntVal(
        val field0: Int
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
            writer.writeI32(this.field0)
        }
    }
    data class LongVal(
        val field0: Long
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 8
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(6.toUInt())
            writer.writeI64(this.field0)
        }
    }
    data class FloatVal(
        val field0: Float
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(7.toUInt())
            writer.writeF32(this.field0)
        }
    }
    data class DoubleVal(
        val field0: Double
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 8
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(8.toUInt())
            writer.writeF64(this.field0)
        }
    }
    data class StringVal(
        val field0: String
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.field0)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(9.toUInt())
            writer.writeString(this.field0)
        }
    }
    data class TypeVal(
        val field0: String
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.field0)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(10.toUInt())
            writer.writeString(this.field0)
        }
    }
    data class ProtoVal(
        val field0: String
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.field0)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(11.toUInt())
            writer.writeString(this.field0)
        }
    }
    data class HandleVal(
        val field0: app.reseam.patch.types.HandleRef
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(12.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class FieldVal(
        val field0: app.reseam.patch.types.FieldRef
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(13.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class MethodVal(
        val field0: app.reseam.patch.types.MethodRef
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(14.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class EnumVal(
        val field0: app.reseam.patch.types.FieldRef
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(15.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class ArrayVal(
        val field0: List<app.reseam.patch.types.EncodedVal>
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.field0.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(16.toUInt())
            writer.writeSequence(this.field0, this.field0.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        }
    }
    data class AnnotationVal(
        val field0: app.reseam.patch.types.AnnotationValue
    ) : EncodedVal() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(17.toUInt())
            this.field0.writeTo(writer)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): EncodedVal {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Null
                1.toUInt() -> BoolVal(reader.readBool())
                2.toUInt() -> ByteVal(reader.readI8())
                3.toUInt() -> ShortVal(reader.readI16())
                4.toUInt() -> CharVal(reader.readU16())
                5.toUInt() -> IntVal(reader.readI32())
                6.toUInt() -> LongVal(reader.readI64())
                7.toUInt() -> FloatVal(reader.readF32())
                8.toUInt() -> DoubleVal(reader.readF64())
                9.toUInt() -> StringVal(reader.readString())
                10.toUInt() -> TypeVal(reader.readString())
                11.toUInt() -> ProtoVal(reader.readString())
                12.toUInt() -> HandleVal(app.reseam.patch.types.HandleRef.fromReader(reader))
                13.toUInt() -> FieldVal(app.reseam.patch.types.FieldRef.fromReader(reader))
                14.toUInt() -> MethodVal(app.reseam.patch.types.MethodRef.fromReader(reader))
                15.toUInt() -> EnumVal(app.reseam.patch.types.FieldRef.fromReader(reader))
                16.toUInt() -> ArrayVal(reader.readSequence({ reader -> app.reseam.patch.types.EncodedVal.fromReader(reader) }))
                17.toUInt() -> AnnotationVal(app.reseam.patch.types.AnnotationValue.fromReader(reader))
                else -> throw IllegalArgumentException("unknown EncodedVal tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): EncodedVal {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class HandleRef {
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


    data class Field(
        val field0: app.reseam.patch.types.FieldHandleRef
    ) : HandleRef() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            this.field0.writeTo(writer)
        }
    }
    data class Method(
        val field0: app.reseam.patch.types.MethodHandleRef
    ) : HandleRef() {
        internal override fun wireSize(): Int {
            return 4 + this.field0.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.field0.writeTo(writer)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): HandleRef {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Field(app.reseam.patch.types.FieldHandleRef.fromReader(reader))
                1.toUInt() -> Method(app.reseam.patch.types.MethodHandleRef.fromReader(reader))
                else -> throw IllegalArgumentException("unknown HandleRef tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): HandleRef {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * A JavaScript module compiled to Hermes bytecode.
 */
sealed class HermesModule {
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
     * The app runtime's module, which the engine provides.
     */
    object AppRuntime : HermesModule() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    /**
     * A JavaScript extension in the running patch's bundle, with every app module it imports.
     */
    data class Bundle(
        val name: String,
        val imports: List<app.reseam.patch.types.HermesImport>
    ) : HermesModule() {
        internal override fun wireSize(): Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.name) + 4 + this.imports.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeString(this.name)
            writer.writeSequence(this.imports, this.imports.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): HermesModule {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> AppRuntime
                1.toUInt() -> Bundle(reader.readString(), reader.readSequence({ reader -> app.reseam.patch.types.HermesImport.fromReader(reader) }))
                else -> throw IllegalArgumentException("unknown HermesModule tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): HermesModule {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * Where a hook's code runs in an app function.
 */
enum class HermesHookKind(val value: Int) {
    BEFORE(0),
    AFTER(1),
    REPLACE(2);

    companion object {
        fun fromValue(value: Int): HermesHookKind =
            entries.first { it.value == value }
    }
}


sealed class HermesStatement {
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


    data class Call(
        val into: UInt,
        val module: app.reseam.patch.types.HermesModule,
        val export: String,
        val arguments: List<app.reseam.patch.types.HermesOperand>
    ) : HermesStatement() {
        internal override fun wireSize(): Int {
            return 4 + 4 + this.module.wireSize() + 4 + Utf8Codec.maxBytes(this.export) + 4 + this.arguments.sumOf { __boltffi_value_0 -> val __boltffi_size: kotlin.Int = __boltffi_value_0.wireSize(); __boltffi_size }
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeU32(this.into)
            this.module.writeTo(writer)
            writer.writeString(this.export)
            writer.writeSequence(this.arguments, this.arguments.size, { writer, __boltffi_value_0 -> __boltffi_value_0.writeTo(writer) })
        }
    }
    data class Assign(
        val place: app.reseam.patch.types.HermesPlace,
        val value: app.reseam.patch.types.HermesOperand
    ) : HermesStatement() {
        internal override fun wireSize(): Int {
            return 4 + this.place.wireSize() + this.value.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.place.writeTo(writer)
            this.value.writeTo(writer)
        }
    }
    data class Return(
        val value: app.reseam.patch.types.HermesOperand
    ) : HermesStatement() {
        internal override fun wireSize(): Int {
            return 4 + this.value.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            this.value.writeTo(writer)
        }
    }
    data class Branch(
        val condition: app.reseam.patch.types.HermesCondition,
        val then: UInt,
        val otherwise: UInt
    ) : HermesStatement() {
        internal override fun wireSize(): Int {
            return 4 + this.condition.wireSize() + 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            this.condition.writeTo(writer)
            writer.writeU32(this.then)
            writer.writeU32(this.otherwise)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): HermesStatement {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Call(reader.readU32(), app.reseam.patch.types.HermesModule.fromReader(reader), reader.readString(), reader.readSequence({ reader -> app.reseam.patch.types.HermesOperand.fromReader(reader) }))
                1.toUInt() -> Assign(app.reseam.patch.types.HermesPlace.fromReader(reader), app.reseam.patch.types.HermesOperand.fromReader(reader))
                2.toUInt() -> Return(app.reseam.patch.types.HermesOperand.fromReader(reader))
                3.toUInt() -> Branch(app.reseam.patch.types.HermesCondition.fromReader(reader), reader.readU32(), reader.readU32())
                else -> throw IllegalArgumentException("unknown HermesStatement tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): HermesStatement {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class HermesPlace {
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


    data class Param(
        val index: UInt
    ) : HermesPlace() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            writer.writeU32(this.index)
        }
    }
    object Result : HermesPlace() {
        internal override fun wireSize(): Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
        }
    }
    data class Slot(
        val index: UInt
    ) : HermesPlace() {
        internal override fun wireSize(): Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            writer.writeU32(this.index)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): HermesPlace {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Param(reader.readU32())
                1.toUInt() -> Result
                2.toUInt() -> Slot(reader.readU32())
                else -> throw IllegalArgumentException("unknown HermesPlace tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): HermesPlace {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class HermesOperand {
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


    object Receiver : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
        }
    }
    data class Param(
        val index: UInt
    ) : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            writer.writeU32(this.index)
        }
    }
    object Result : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
        }
    }
    data class Slot(
        val index: UInt
    ) : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            writer.writeU32(this.index)
        }
    }
    object Undefined : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
        }
    }
    object Null : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
        }
    }
    data class Bool(
        val value: Boolean
    ) : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 1
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(6.toUInt())
            writer.writeBool(this.value)
        }
    }
    data class Int(
        val value: kotlin.Int
    ) : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(7.toUInt())
            writer.writeI32(this.value)
        }
    }
    data class Text(
        val value: String
    ) : HermesOperand() {
        internal override fun wireSize(): kotlin.Int {
            return 4 + 4 + Utf8Codec.maxBytes(this.value)
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(8.toUInt())
            writer.writeString(this.value)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): HermesOperand {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> Receiver
                1.toUInt() -> Param(reader.readU32())
                2.toUInt() -> Result
                3.toUInt() -> Slot(reader.readU32())
                4.toUInt() -> Undefined
                5.toUInt() -> Null
                6.toUInt() -> Bool(reader.readBool())
                7.toUInt() -> Int(reader.readI32())
                8.toUInt() -> Text(reader.readString())
                else -> throw IllegalArgumentException("unknown HermesOperand tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): HermesOperand {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


sealed class HermesCondition {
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


    data class True(
        val value: app.reseam.patch.types.HermesOperand
    ) : HermesCondition() {
        internal override fun wireSize(): Int {
            return 4 + this.value.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(0.toUInt())
            this.value.writeTo(writer)
        }
    }
    data class False(
        val value: app.reseam.patch.types.HermesOperand
    ) : HermesCondition() {
        internal override fun wireSize(): Int {
            return 4 + this.value.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(1.toUInt())
            this.value.writeTo(writer)
        }
    }
    data class Null(
        val value: app.reseam.patch.types.HermesOperand
    ) : HermesCondition() {
        internal override fun wireSize(): Int {
            return 4 + this.value.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(2.toUInt())
            this.value.writeTo(writer)
        }
    }
    data class NotNull(
        val value: app.reseam.patch.types.HermesOperand
    ) : HermesCondition() {
        internal override fun wireSize(): Int {
            return 4 + this.value.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(3.toUInt())
            this.value.writeTo(writer)
        }
    }
    data class Equal(
        val left: app.reseam.patch.types.HermesOperand,
        val right: app.reseam.patch.types.HermesOperand
    ) : HermesCondition() {
        internal override fun wireSize(): Int {
            return 4 + this.left.wireSize() + this.right.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(4.toUInt())
            this.left.writeTo(writer)
            this.right.writeTo(writer)
        }
    }
    data class NotEqual(
        val left: app.reseam.patch.types.HermesOperand,
        val right: app.reseam.patch.types.HermesOperand
    ) : HermesCondition() {
        internal override fun wireSize(): Int {
            return 4 + this.left.wireSize() + this.right.wireSize()
        }

        internal override fun writeTo(writer: WireWriter) {
            writer.writeU32(5.toUInt())
            this.left.writeTo(writer)
            this.right.writeTo(writer)
        }
    }

    companion object {
        internal fun fromReader(reader: WireReader): HermesCondition {
            val tag = reader.readU32()
            return when (tag) {
                0.toUInt() -> True(app.reseam.patch.types.HermesOperand.fromReader(reader))
                1.toUInt() -> False(app.reseam.patch.types.HermesOperand.fromReader(reader))
                2.toUInt() -> Null(app.reseam.patch.types.HermesOperand.fromReader(reader))
                3.toUInt() -> NotNull(app.reseam.patch.types.HermesOperand.fromReader(reader))
                4.toUInt() -> Equal(app.reseam.patch.types.HermesOperand.fromReader(reader), app.reseam.patch.types.HermesOperand.fromReader(reader))
                5.toUInt() -> NotEqual(app.reseam.patch.types.HermesOperand.fromReader(reader), app.reseam.patch.types.HermesOperand.fromReader(reader))
                else -> throw IllegalArgumentException("unknown HermesCondition tag: $tag")
            }
        }

        internal fun fromByteArray(bytes: ByteArray): HermesCondition {
            val reader = WireReader(bytes)
            return fromReader(reader)
        }
    }
}


/**
 * An ABI whose native code can be edited.
 */
enum class NativeLibraryAbi(val value: Int) {
    ARM64_V8A(0),
    ARMEABI_V7A(1);

    companion object {
        fun fromValue(value: Int): NativeLibraryAbi =
            entries.first { it.value == value }
    }
}
