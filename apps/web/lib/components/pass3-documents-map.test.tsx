import {
    MapClusterLayer,
    MapMarker,
    MapPopup,
    MapRoute,
    Map as MapView,
    MarkerPopup,
    MarkerTooltip,
} from "@repo/design-system/components/ui/map";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
    maps: [] as FakeMap[],
    popups: [] as FakePopup[],
    GeoJSONSource: class {
        setData = vi.fn((_data: unknown) => Promise.resolve());
        getClusterExpansionZoom = vi.fn((_clusterId: number) =>
            Promise.resolve(8),
        );
    },
    ErrorEvent: class {
        readonly type = "error";
        constructor(readonly error: Error) {}
    },
}));
type Handler = (...args: unknown[]) => void;
class FakeMap {
    handlers = new globalThis.Map<string, Handler>();
    registrations = 0;
    layers = new Set<string>();
    sources = new globalThis.Map<
        string,
        InstanceType<typeof mocks.GeoJSONSource>
    >();
    canvas = { style: { cursor: "" } };
    fire = vi.fn();
    easeTo = vi.fn();
    constructor() {
        mocks.maps.push(this);
    }
    on(event: string, layerOrHandler: string | Handler, handler?: Handler) {
        this.registrations++;
        this.handlers.set(
            `${event}:${typeof layerOrHandler === "string" ? layerOrHandler : ""}`,
            handler ?? (layerOrHandler as Handler),
        );
    }
    off(event: string, layerOrHandler: string | Handler) {
        this.handlers.delete(
            `${event}:${typeof layerOrHandler === "string" ? layerOrHandler : ""}`,
        );
    }
    remove() {}
    addSource(id: string) {
        this.sources.set(id, new mocks.GeoJSONSource());
    }
    getSource(id: string) {
        return this.sources.get(id);
    }
    removeSource(id: string) {
        this.sources.delete(id);
    }
    addLayer(layer: { id: string }) {
        this.layers.add(layer.id);
    }
    getLayer(id: string) {
        return this.layers.has(id);
    }
    removeLayer(id: string) {
        this.layers.delete(id);
    }
    queryRenderedFeatures() {
        return [
            {
                properties: { cluster_id: 1, point_count: 3 },
                geometry: { type: "Point", coordinates: [1, 2] },
            },
        ];
    }
    setPaintProperty() {}
    getCanvas() {
        return this.canvas;
    }
}
class FakePopup {
    close?: () => void;
    coordinates = { lng: 0, lat: 0 };
    constructor() {
        mocks.popups.push(this);
    }
    setMaxWidth() {
        return this;
    }
    setLngLat(coords: [number, number]) {
        this.coordinates = { lng: coords[0], lat: coords[1] };

        return this;
    }
    getLngLat() {
        return this.coordinates;
    }
    setDOMContent() {
        return this;
    }
    addTo() {
        return this;
    }
    setOffset() {
        return this;
    }
    on(_event: string, handler: () => void) {
        this.close = handler;
    }
    off() {
        this.close = undefined;
    }
    isOpen() {
        return true;
    }
    remove() {}
}
function constructMap() {
    return new FakeMap();
}
function constructPopup() {
    return new FakePopup();
}
vi.mock(
    "../../../../packages/design-system/node_modules/maplibre-gl/dist/maplibre-gl.mjs",
    () => ({
        getVersion: () => "test",
        setWorkerUrl: vi.fn(),
        GeoJSONSource: mocks.GeoJSONSource,
        ErrorEvent: mocks.ErrorEvent,
        Map: vi.fn(constructMap),
        Popup: vi.fn(constructPopup),
    }),
);
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    mocks.maps.length = 0;
    mocks.popups.length = 0;
    document.documentElement.className = "light";
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
});
afterEach(async () => {
    vi.unstubAllGlobals();
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});
it("keeps marker and popup browser construction behind the map's client gate during SSR", () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    expect(() =>
        renderToString(
            <MapView theme="light">
                <MapMarker longitude={1} latitude={2}>
                    <MarkerPopup>Popup</MarkerPopup>
                    <MarkerTooltip>Tip</MarkerTooltip>
                </MapMarker>
                <MapPopup longitude={1} latitude={2}>
                    Map popup
                </MapPopup>
            </MapView>,
        ),
    ).not.toThrow();
    expect(mocks.maps).toHaveLength(0);
    expect(mocks.popups).toHaveLength(0);
});
it("keeps a popup close subscription while reading the latest committed callback", async () => {
    const first = vi.fn();
    const second = vi.fn();
    await act(async () =>
        root.render(
            <MapView theme="light">
                <MapPopup longitude={1} latitude={2} onClose={first}>
                    Popup
                </MapPopup>
            </MapView>,
        ),
    );
    const popup = mocks.popups[0];
    const handler = popup.close;
    await act(async () =>
        root.render(
            <MapView theme="light">
                <MapPopup longitude={1} latitude={2} onClose={second}>
                    Popup
                </MapPopup>
            </MapView>,
        ),
    );
    expect(popup.close).toBe(handler);
    popup.close?.();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
});
it("uses current route callbacks without rebinding map subscriptions", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const render = (callback: () => void) =>
        root.render(
            <MapView theme="light">
                <MapRoute
                    id="route"
                    coordinates={[
                        [0, 0],
                        [1, 1],
                    ]}
                    onClick={callback}
                    onMouseEnter={callback}
                    onMouseLeave={callback}
                />
            </MapView>,
        );
    await act(async () => render(first));
    const map = mocks.maps[0];
    await act(async () => {
        map.handlers.get("load:")?.();
        map.handlers.get("style.load:")?.();
    });
    const registrations = map.registrations;
    await act(async () => render(second));
    expect(map.registrations).toBe(registrations);
    for (const event of ["click", "mouseenter", "mouseleave"])
        map.handlers.get(`${event}:route-layer-route`)?.();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(3);
});

it("uses current cluster and point handlers without rebinding their subscriptions", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const data = { type: "FeatureCollection" as const, features: [] };
    const render = (callback: () => void) =>
        root.render(
            <MapView theme="light">
                <MapClusterLayer
                    data={data}
                    onClusterClick={callback}
                    onPointClick={callback}
                />
            </MapView>,
        );
    await act(async () => render(first));
    const map = mocks.maps[0];
    await act(async () => {
        map.handlers.get("load:")?.();
        map.handlers.get("style.load:")?.();
    });
    const registrations = map.registrations;
    await act(async () => render(second));
    expect(map.registrations).toBe(registrations);
    const clickHandlers = [...map.handlers].filter(([key]) =>
        key.startsWith("click:"),
    );
    expect(clickHandlers).toHaveLength(2);
    await act(async () => {
        for (const [, handler] of clickHandlers)
            handler({
                point: {},
                lngLat: { lng: 1 },
                features: [
                    {
                        type: "Feature",
                        geometry: { type: "Point", coordinates: [1, 2] },
                        properties: {},
                    },
                ],
            });
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(2);
});

it("settles failed source updates and ignores updates superseded by source removal", async () => {
    const renderRoute = (end: number) =>
        root.render(
            <MapView theme="light">
                <MapRoute
                    id="updates"
                    coordinates={[
                        [0, 0],
                        [end, end],
                    ]}
                />
            </MapView>,
        );
    await act(async () => renderRoute(1));
    const map = mocks.maps[0];
    await act(async () => {
        map.handlers.get("load:")?.();
        map.handlers.get("style.load:")?.();
    });
    const source = map.getSource("route-source-updates");
    if (!source) throw new Error("Route source was not created");
    expect(source.setData).toHaveBeenLastCalledWith({
        type: "Feature",
        properties: {},
        geometry: {
            type: "LineString",
            coordinates: [
                [0, 0],
                [1, 1],
            ],
        },
    });

    const failure = new Error("Worker update failed");
    source.setData.mockRejectedValueOnce(failure);
    await act(async () => renderRoute(2));
    expect(map.fire).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
            type: "error",
            error: failure,
        }),
    );

    let rejectUpdate: ((reason: Error) => void) | undefined;
    source.setData.mockReturnValueOnce(
        new Promise<void>((_, reject) => {
            rejectUpdate = reject;
        }),
    );
    await act(async () => renderRoute(3));
    await act(async () => root.render(<MapView theme="light" />));
    expect(map.getSource("route-source-updates")).toBeUndefined();
    await act(async () => {
        if (!rejectUpdate) throw new Error("Update did not start");
        rejectUpdate(new Error("Source was removed"));
    });
    expect(map.fire).toHaveBeenCalledTimes(1);
});

it("awaits cluster expansion and safely settles failures or a removed source", async () => {
    await act(async () =>
        root.render(
            <MapView theme="light">
                <MapClusterLayer
                    data={{ type: "FeatureCollection", features: [] }}
                />
            </MapView>,
        ),
    );
    const map = mocks.maps[0];
    await act(async () => {
        map.handlers.get("load:")?.();
        map.handlers.get("style.load:")?.();
    });
    const source = [...map.sources.values()][0];
    const click = [...map.handlers].find(([key]) =>
        key.startsWith("click:clusters-"),
    )?.[1];
    if (!source || !click) throw new Error("Cluster source was not created");

    await act(async () => click({ point: {} }));
    expect(source.getClusterExpansionZoom).toHaveBeenCalledWith(1);
    expect(map.easeTo).toHaveBeenCalledExactlyOnceWith({
        center: [1, 2],
        zoom: 8,
    });

    const failure = new Error("Cluster worker failed");
    source.getClusterExpansionZoom.mockRejectedValueOnce(failure);
    await act(async () => click({ point: {} }));
    expect(map.fire).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
            type: "error",
            error: failure,
        }),
    );

    let resolveExpansion: ((zoom: number) => void) | undefined;
    source.getClusterExpansionZoom.mockReturnValueOnce(
        new Promise<number>((resolve) => {
            resolveExpansion = resolve;
        }),
    );
    await act(async () => {
        click({ point: {} });
    });
    await act(async () => root.render(<MapView theme="light" />));
    await act(async () => {
        if (!resolveExpansion) throw new Error("Expansion did not start");
        resolveExpansion(10);
    });
    await act(async () => click({ point: {} }));
    expect(map.easeTo).toHaveBeenCalledTimes(1);
    expect(map.fire).toHaveBeenCalledTimes(1);
});
