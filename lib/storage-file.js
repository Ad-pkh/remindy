import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
const MAX_HISTORY_FILE_BYTES = 1024 * 1024;

const NOFOLLOW = Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS;
const ATTRIBUTES = 'standard::type,standard::is-symlink,unix::mode';

function operation(object, method, finish, args) {
    return new Promise((resolve, reject) => {
        try {
            object[method](...args, (source, result) => {
                try {
                    resolve(source[finish](result));
                } catch (error) {
                    reject(error);
                }
            });
        } catch (error) {
            reject(error);
        }
    });
}

async function info(file) {
    try {
        return await operation(file, 'query_info_async', 'query_info_finish',
            [ATTRIBUTES, NOFOLLOW, GLib.PRIORITY_DEFAULT, null]);
    } catch (error) {
        if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
            return null;
        throw error;
    }
}

function checkType(metadata, type) {
    if (metadata && (metadata.get_is_symlink() || metadata.get_file_type() !== type))
        throw new Error('Unsafe history storage type');
}

async function mode(file, permissions) {
    const attributes = new Gio.FileInfo();
    attributes.set_attribute_uint32('unix::mode', permissions);
    const [success] = await operation(file, 'set_attributes_async', 'set_attributes_finish',
        [attributes, NOFOLLOW, GLib.PRIORITY_DEFAULT, null]);
    if (!success)
        throw new Error('Reminder permissions could not be set');
}

async function ensureDirectory(directory) {
    const metadata = await info(directory);
    checkType(metadata, Gio.FileType.DIRECTORY);
    if (!metadata) {
        const parent = directory.get_parent();
        if (!parent)
            throw new Error('Reminder directory unavailable');
        await ensureDirectory(parent);
        try {
            await operation(directory, 'make_directory_async', 'make_directory_finish',
                [GLib.PRIORITY_DEFAULT, null]);
        } catch (error) {
            if (!error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
                throw error;
        }
        checkType(await info(directory), Gio.FileType.DIRECTORY);
    }
}

export class FileStorage {
    constructor(dataDirectory = GLib.get_user_data_dir()) {
        this._directory = Gio.File.new_for_path(dataDirectory).get_child('remindy');
        this._file = this._directory.get_child('reminders.json');
    }

    async read() {
        let stream = null;
        try {
            const directoryInfo = await info(this._directory);
            checkType(directoryInfo, Gio.FileType.DIRECTORY);
            if (!directoryInfo)
                return null;
            await mode(this._directory, 0o700);
            const fileInfo = await info(this._file);
            checkType(fileInfo, Gio.FileType.REGULAR);
            if (!fileInfo)
                return null;
            await mode(this._file, 0o600);
            stream = await operation(this._file, 'read_async', 'read_finish', [GLib.PRIORITY_DEFAULT, null]);
            const chunks = [];
            let length = 0;
            while (length <= MAX_HISTORY_FILE_BYTES) {
                const bytes = await operation(stream, 'read_bytes_async', 'read_bytes_finish',
                    [MAX_HISTORY_FILE_BYTES + 1 - length, GLib.PRIORITY_DEFAULT, null]);
                const chunk = bytes.get_data();
                if (!chunk.length)
                    break;
                chunks.push(chunk);
                length += chunk.length;
            }
            const contents = new Uint8Array(length);
            let offset = 0;
            for (const chunk of chunks) {
                contents.set(chunk, offset);
                offset += chunk.length;
            }
            return contents;
        } catch {
            throw new Error('Reminder file could not be read');
        } finally {
            if (stream)
                await operation(stream, 'close_async', 'close_finish', [GLib.PRIORITY_DEFAULT, null]);
        }
    }

    async write(bytes) {
        try {
            if (!(bytes instanceof Uint8Array) || bytes.length > MAX_HISTORY_FILE_BYTES)
                throw new Error('Reminder exceeds limit');
            await ensureDirectory(this._directory);
            await mode(this._directory, 0o700);
            const metadata = await info(this._file);
            checkType(metadata, Gio.FileType.REGULAR);
            // PRIVATE + REPLACE_DESTINATION creates a fresh private inode and
            // uses the local backend's atomic replacement without a backup.
            await operation(this._file, 'replace_contents_bytes_async', 'replace_contents_finish',
                [new GLib.Bytes(bytes), null, false,
                    Gio.FileCreateFlags.PRIVATE | Gio.FileCreateFlags.REPLACE_DESTINATION, null]);
        } catch {
            throw new Error('Reminder file could not be saved');
        }
    }
}
