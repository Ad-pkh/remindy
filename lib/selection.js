import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

function transferError(error) {
    const failure = new Error('Selection transfer failed');
    failure.code = error?.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)
        ? 'cancelled' : 'read-error';
    return failure;
}

// The selection is injected: tests use an isolated Meta.Selection, while the
// extension supplies the actual display's selection manager.
export class SelectionBackend {
    constructor(selection, clipboardType = 1) {
        this._selection = selection;
        this.clipboardType = clipboardType;
    }

    subscribe(callback) {
        let id = this._selection.connect('owner-changed', (_selection, type, owner) => {
            callback(type, Boolean(owner));
        });
        return () => {
            if (id) {
                this._selection.disconnect(id);
                id = 0;
            }
        };
    }

    getMimeTypes() {
        return this._selection.get_mimetypes(this.clipboardType) ?? [];
    }

    write(text) {
        try {
            const bytes = new GLib.Bytes(new TextEncoder().encode(text));
            const source = Meta.SelectionSourceMemory.new('text/plain;charset=utf-8', bytes);
            // Selection retains the source until another owner replaces it.
            // Disabling this extension must not erase the system clipboard.
            this._selection.set_owner(this.clipboardType, source);
        } catch {
            throw new Error('Clipboard write failed');
        }
    }

    read(format, maxBytes) {
        const cancellable = new Gio.Cancellable();
        let output = Gio.MemoryOutputStream.new_resizable();
        const close = () => {
            if (!output)
                return;
            try {
                if (!output.is_closed())
                    output.close(null);
            } catch {
                // Cleanup must not leak an exception into the Shell callback.
            } finally {
                output = null;
            }
        };
        const promise = new Promise((resolve, reject) => {
            try {
                this._selection.transfer_async(
                    this.clipboardType, format, maxBytes, output, cancellable,
                    (selection, result) => {
                        try {
                            selection.transfer_finish(result);
                            output.close(null);
                            const bytes = output.steal_as_bytes().get_data();
                            resolve(bytes);
                        } catch (error) {
                            reject(transferError(error));
                        } finally {
                            close();
                        }
                    });
            } catch (error) {
                close();
                reject(transferError(error));
            }
        });
        return {promise, cancel: () => cancellable.cancel()};
    }
}
