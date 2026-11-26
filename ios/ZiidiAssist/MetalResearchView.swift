import MetalKit
import SwiftUI
import simd

enum ResearchSection: Int, CaseIterable, Identifiable {
    case market, events, disclosures, sources

    var id: Int { rawValue }

    var title: String {
        switch self {
        case .market: "Market"
        case .events: "Events"
        case .disclosures: "Disclosures"
        case .sources: "Sources"
        }
    }
}

struct MetalResearchView: View {
    let section: ResearchSection
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var angle: Float = 0
    @GestureState private var drag: Float = 0

    var body: some View {
        VStack(spacing: 10) {
            if let renderer = ResearchMetalResources.shared {
                ResearchMetalSurface(resources: renderer, section: section, angle: reduceMotion ? 0 : angle + drag)
                    .overlay {
                        if !reduceMotion {
                            Color.clear.contentShape(.rect)
                                .simultaneousGesture(DragGesture(minimumDistance: 14)
                                    .updating($drag) { event, state, _ in
                                        if abs(event.translation.width) > abs(event.translation.height) {
                                            state = Float(event.translation.width) / 100
                                        }
                                    }
                                    .onEnded { event in
                                        if abs(event.translation.width) > abs(event.translation.height) {
                                            turn(by: Float(event.translation.width) / 100)
                                        }
                                    })
                        }
                    }
                    .accessibilityHidden(true)
                    .frame(height: 192)
                if !reduceMotion {
                    HStack {
                        Button("Rotate left", systemImage: "arrow.counterclockwise") { turn(by: -0.45) }
                        Button("Reset rotation", systemImage: "viewfinder") { angle = 0 }
                        Button("Rotate right", systemImage: "arrow.clockwise") { turn(by: 0.45) }
                    }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glass)
                    .controlSize(.large)
                    .tint(.white)
                    .padding(.bottom, 12)
                }
            } else {
                IntelligencePrism()
                    .frame(height: 120)
                    .frame(maxWidth: .infinity)
            }
        }
        .background(ZiidiStyle.ink, in: .rect(cornerRadius: 22))
        .clipShape(.rect(cornerRadius: 22))
        .onChange(of: section) { _, _ in angle = 0 }
    }

    private func turn(by delta: Float) {
        angle = (angle + delta).truncatingRemainder(dividingBy: 2 * .pi)
    }
}

@MainActor
private final class ResearchMetalResources {
    static let shared = ResearchMetalResources()
    let device: any MTLDevice
    let queue: any MTLCommandQueue
    let pipeline: any MTLRenderPipelineState
    let depth: any MTLDepthStencilState
    let meshes: [Mesh]

    struct Vertex {
        var position: SIMD4<Float>
        var normal: SIMD4<Float>
        var color: SIMD4<Float>
    }

    struct Mesh {
        let buffer: any MTLBuffer
        let count: Int
    }

    private init?() {
        guard let device = MTLCreateSystemDefaultDevice(), let queue = device.makeCommandQueue(),
              let library = try? device.makeLibrary(source: Self.shader, options: nil) else { return nil }
        let pipelineSpec = MTLRenderPipelineDescriptor()
        pipelineSpec.vertexFunction = library.makeFunction(name: "researchVertex")
        pipelineSpec.fragmentFunction = library.makeFunction(name: "researchFragment")
        pipelineSpec.colorAttachments[0].pixelFormat = .bgra8Unorm
        pipelineSpec.depthAttachmentPixelFormat = .depth32Float
        let depthSpec = MTLDepthStencilDescriptor()
        depthSpec.depthCompareFunction = .less
        depthSpec.isDepthWriteEnabled = true
        guard let pipeline = try? device.makeRenderPipelineState(descriptor: pipelineSpec),
              let depth = device.makeDepthStencilState(descriptor: depthSpec) else { return nil }

        let meshes = ResearchSection.allCases.compactMap { section -> Mesh? in
            let vertices = Self.vertices(for: section)
            return vertices.withUnsafeBytes { bytes in
                guard let base = bytes.baseAddress,
                      let buffer = device.makeBuffer(bytes: base, length: bytes.count) else { return nil }
                return Mesh(buffer: buffer, count: vertices.count)
            }
        }
        guard meshes.count == ResearchSection.allCases.count else { return nil }
        self.device = device
        self.queue = queue
        self.pipeline = pipeline
        self.depth = depth
        self.meshes = meshes
    }

    private static func vertices(for section: ResearchSection) -> [Vertex] {
        typealias V = SIMD3<Float>
        let jade = SIMD4<Float>(0.11, 0.71, 0.59, 1)
        let gold = SIMD4<Float>(0.96, 0.69, 0.34, 1)
        let blue = SIMD4<Float>(0.23, 0.49, 0.80, 1)
        var result: [Vertex] = []

        func triangle(_ a: V, _ b: V, _ c: V, _ color: SIMD4<Float>) {
            let normal = simd_normalize(simd_cross(b - a, c - a))
            for p in [a, b, c] {
                result.append(Vertex(position: SIMD4(p, 1), normal: SIMD4(normal, 0), color: color))
            }
        }

        func box(center: V, halfSize h: V, color: SIMD4<Float>) {
            let p = [
                V(-h.x, -h.y, -h.z), V(h.x, -h.y, -h.z), V(h.x, h.y, -h.z), V(-h.x, h.y, -h.z),
                V(-h.x, -h.y, h.z), V(h.x, -h.y, h.z), V(h.x, h.y, h.z), V(-h.x, h.y, h.z)
            ].map { $0 + center }
            for face in [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [7, 6, 2, 3], [0, 4, 7, 3], [5, 1, 2, 6]] {
                triangle(p[face[0]], p[face[1]], p[face[2]], color)
                triangle(p[face[0]], p[face[2]], p[face[3]], color)
            }
        }

        switch section {
        case .market:
            let sides = 8
            let ring = (0..<sides).map { i -> V in
                let azimuth = Float(i) * 2 * .pi / Float(sides)
                return V(cos(azimuth) * 0.80, 0, sin(azimuth) * 0.80)
            }
            for i in ring.indices {
                let a = ring[i], b = ring[(i + 1) % sides]
                triangle(V(0, 1.05, 0), b, a, i.isMultiple(of: 3) ? gold : jade)
                triangle(V(0, -0.62, 0), a, b, blue)
            }
        case .events, .disclosures:
            box(center: V(-0.34, 0.13, -0.31), halfSize: V(0.42, 0.64, 0.07), color: blue)
            box(center: V(0, 0, 0.02), halfSize: V(0.42, 0.64, 0.07), color: jade)
            box(center: V(0.34, -0.13, 0.35), halfSize: V(0.42, 0.64, 0.07), color: gold)
        case .sources:
            box(center: V(0, -0.42, 0), halfSize: V(0.71, 0.13, 0.57), color: blue)
            box(center: V(0, 0.02, 0), halfSize: V(0.56, 0.13, 0.46), color: jade)
            box(center: V(0, 0.46, 0), halfSize: V(0.42, 0.13, 0.34), color: gold)
        }
        return result
    }

    private static let shader = """
    #include <metal_stdlib>
    using namespace metal;

    struct Vertex { float4 position; float4 normal; float4 color; };
    struct Varying { float4 position [[position]]; float3 normal; float4 color; };

    vertex Varying researchVertex(uint index [[vertex_id]], const device Vertex *vertices [[buffer(0)]],
                                  constant float4 &camera [[buffer(1)]]) {
        const Vertex v = vertices[index];
        float cy = cos(camera.x), sy = sin(camera.x);
        float cx = cos(camera.y), sx = sin(camera.y);
        float3x3 yaw = float3x3(float3(cy, 0, -sy), float3(0, 1, 0), float3(sy, 0, cy));
        float3x3 pitch = float3x3(float3(1, 0, 0), float3(0, cx, sx), float3(0, -sx, cx));
        float3 p = pitch * yaw * v.position.xyz;
        float w = 1.0 - p.z * 0.16;
        return { float4(p.x * camera.z, p.y * camera.w, 0.50 - p.z * 0.28, w),
                 pitch * yaw * v.normal.xyz, v.color };
    }

    fragment float4 researchFragment(Varying in [[stage_in]]) {
        float diffuse = max(0.0, dot(normalize(in.normal), normalize(float3(-0.35, 0.68, 0.64))));
        float3 shaded = in.color.rgb * (0.44 + 0.56 * diffuse);
        float3 specular = float3(0.22, 0.19, 0.13) * pow(diffuse, 12.0);
        return float4(shaded + specular, 1.0);
    }
    """
}

private struct ResearchMetalSurface: UIViewRepresentable {
    let resources: ResearchMetalResources
    let section: ResearchSection
    let angle: Float

    func makeCoordinator() -> Renderer { Renderer(resources: resources) }

    func makeUIView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: resources.device)
        view.colorPixelFormat = .bgra8Unorm
        view.depthStencilPixelFormat = .depth32Float
        view.clearColor = MTLClearColor(red: 0.02, green: 0.11, blue: 0.15, alpha: 1)
        view.isPaused = true
        view.enableSetNeedsDisplay = true
        view.isUserInteractionEnabled = false
        view.delegate = context.coordinator
        return view
    }

    func updateUIView(_ view: MTKView, context: Context) {
        context.coordinator.section = section
        context.coordinator.angle = angle
        view.setNeedsDisplay()
    }

    @MainActor
    final class Renderer: NSObject, MTKViewDelegate {
        let resources: ResearchMetalResources
        var section = ResearchSection.market
        var angle: Float = 0

        init(resources: ResearchMetalResources) { self.resources = resources }

        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {
            view.setNeedsDisplay()
        }

        func draw(in view: MTKView) {
            guard view.drawableSize.width > 0, view.drawableSize.height > 0,
                  let pass = view.currentRenderPassDescriptor, let drawable = view.currentDrawable,
                  let commands = resources.queue.makeCommandBuffer(),
                  let encoder = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
            let mesh = resources.meshes[section.rawValue]
            let aspect = Float(view.drawableSize.width / view.drawableSize.height)
            var camera = SIMD4<Float>(0.48 + angle, -0.27, 0.83 / max(1, aspect), 0.83 * min(1, aspect))
            encoder.setRenderPipelineState(resources.pipeline)
            encoder.setDepthStencilState(resources.depth)
            encoder.setVertexBuffer(mesh.buffer, offset: 0, index: 0)
            encoder.setVertexBytes(&camera, length: MemoryLayout<SIMD4<Float>>.stride, index: 1)
            encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: mesh.count)
            encoder.endEncoding()
            commands.present(drawable)
            commands.commit()
        }
    }
}
