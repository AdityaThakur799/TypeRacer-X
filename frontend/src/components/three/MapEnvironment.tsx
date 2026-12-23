import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getAsphaltBumpTexture,
  getAsphaltTexture,
  getBuildingTexture,
  getCheckeredTexture,
  getGroundTexture,
  getSkyGradientTexture,
} from './textures';

interface MapEnvironmentProps {
  mapId: string;
  scrollSpeed?: number; // fallback for static preview
  scrollSpeedRef?: React.MutableRefObject<number>; // 60 FPS zero-rerender velocity ref
  shadows?: boolean;
}

const ROAD_WIDTH = 16;
const SEGMENT_LEN = 260;

export const MapEnvironment: React.FC<MapEnvironmentProps> = React.memo(({ mapId, scrollSpeed = 16, scrollSpeedRef, shadows = true }) => {
  const propGroupRef = useRef<THREE.Group>(null);
  const lampGroupRef = useRef<THREE.Group>(null);
  const streaksRef = useRef<THREE.Points>(null);

  const palette = useMemo(() => {
    switch (mapId) {
      case 'mountain-highway':
        return {
          skyTop: '#2466a8',
          skyMid: '#7cb5ea',
          skyHorizon: '#dceeff',
          fog: '#b6d6f2',
          fogNear: 52,
          fogFar: 250,
          edge: '#cbd5e1',
          lamp: '#fef9c3',
          ambient: 1.05,
          dirColor: '#fff6e3',
          dirIntensity: 2.35,
          hemiSky: '#a8d5ff',
          hemiGround: '#3d523a',
          hasGlow: false,
        };
      case 'desert-racing':
        return {
          skyTop: '#5c3b66',
          skyMid: '#db7a4a',
          skyHorizon: '#fcd18f',
          fog: '#e49d62',
          fogNear: 46,
          fogFar: 230,
          edge: '#f59e0b',
          lamp: '#fde68a',
          ambient: 0.92,
          dirColor: '#ffd49b',
          dirIntensity: 2.6,
          hemiSky: '#ffb074',
          hemiGround: '#7a4420',
          hasGlow: false,
        };
      case 'forest-road':
        return {
          skyTop: '#2e5745',
          skyMid: '#5f8a71',
          skyHorizon: '#b8d4b9',
          fog: '#688f74',
          fogNear: 38,
          fogFar: 210,
          edge: '#86efac',
          lamp: '#fef3c7',
          ambient: 0.92,
          dirColor: '#f1fad2',
          dirIntensity: 2.1,
          hemiSky: '#c7e8cc',
          hemiGround: '#1a2e1e',
          hasGlow: false,
        };
      case 'tokyo-night':
        return {
          skyTop: '#040614',
          skyMid: '#12163b',
          skyHorizon: '#2a1d4f',
          fog: '#131636',
          fogNear: 38,
          fogFar: 215,
          edge: '#38bdf8',
          lamp: '#fda4af',
          ambient: 0.62,
          dirColor: '#9ac1ff',
          dirIntensity: 1.25,
          hemiSky: '#4355a6',
          hemiGround: '#1d102a',
          hasGlow: true,
        };
      case 'space-station':
        return {
          skyTop: '#01030a',
          skyMid: '#070e24',
          skyHorizon: '#16254f',
          fog: '#0a1228',
          fogNear: 60,
          fogFar: 265,
          edge: '#22d3ee',
          lamp: '#818cf8',
          ambient: 0.68,
          dirColor: '#b5c2ff',
          dirIntensity: 1.75,
          hemiSky: '#3b3794',
          hemiGround: '#0a0f1d',
          hasGlow: true,
        };
      case 'racing-circuit':
        return {
          skyTop: '#0b1428',
          skyMid: '#1d2d4e',
          skyHorizon: '#42597d',
          fog: '#243554',
          fogNear: 48,
          fogFar: 240,
          edge: '#ef4444',
          lamp: '#f8fafc',
          ambient: 0.82,
          dirColor: '#e8f1ff',
          dirIntensity: 1.9,
          hemiSky: '#7d98c4',
          hemiGround: '#1e3124',
          hasGlow: false,
        };
      case 'neon-cyber-city':
      default:
        return {
          skyTop: '#040714',
          skyMid: '#0c1836',
          skyHorizon: '#1b1d45',
          fog: '#0b1530',
          fogNear: 40,
          fogFar: 225,
          edge: '#00e5ff',
          lamp: '#00e5ff',
          ambient: 0.62,
          dirColor: '#8ad8ff',
          dirIntensity: 1.25,
          hemiSky: '#0e7490',
          hemiGround: '#3b0764',
          hasGlow: true,
        };
    }
  }, [mapId]);

  // Crisp procedural PBR textures
  const asphaltTex = useMemo(() => getAsphaltTexture(mapId), [mapId]);
  const asphaltBump = useMemo(() => getAsphaltBumpTexture(), []);
  const groundTex = useMemo(() => getGroundTexture(mapId), [mapId]);
  const skyTex = useMemo(
    () => getSkyGradientTexture(palette.skyTop, palette.skyMid, palette.skyHorizon),
    [palette.skyTop, palette.skyMid, palette.skyHorizon]
  );
  const checkeredTex = useMemo(() => getCheckeredTexture(), []);
  const bldgTexA = useMemo(() => getBuildingTexture(0, mapId === 'tokyo-night' ? '#f43f5e' : '#00e5ff', mapId === 'tokyo-night'), [mapId]);
  const bldgTexB = useMemo(() => getBuildingTexture(1, mapId === 'tokyo-night' ? '#38bdf8' : '#ff2e93', mapId === 'tokyo-night'), [mapId]);

  // Deterministic scenery array
  const items = useMemo(() => {
    const arr: Array<{ z: number; side: number; height: number; width: number; depth: number; color: string; variant: number }> = [];
    const seed = (n: number) => {
      const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    for (let i = 0; i < 26; i++) {
      const z = -i * 10;
      for (const side of [-1, 1]) {
        const r1 = seed(i * 7 + (side > 0 ? 1 : 3));
        const r2 = seed(i * 13 + (side > 0 ? 5 : 9));
        const r3 = seed(i * 19 + (side > 0 ? 2 : 6));
        const neonPalette =
          mapId === 'tokyo-night'
            ? ['#f43f5e', '#38bdf8', '#facc15', '#a855f7']
            : ['#00e5ff', '#ff2e93', '#818cf8', '#22d3ee'];
        arr.push({
          z,
          side,
          height: 12 + r1 * 36,
          width: 4.5 + r2 * 7.5,
          depth: 4.5 + r3 * 7.5,
          color: neonPalette[Math.floor(r1 * neonPalette.length)],
          variant: r2,
        });
      }
    }
    return arr;
  }, [mapId]);

  const starPositions = useMemo(() => {
    const arr = new Float32Array(1200);
    for (let i = 0; i < 400; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 290;
      arr[i * 3 + 1] = 16 + Math.random() * 95;
      arr[i * 3 + 2] = -25 - Math.random() * 220;
    }
    return arr;
  }, []);

  const streakPositions = useMemo(() => {
    const arr = new Float32Array(360);
    for (let i = 0; i < 120; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      arr[i * 3] = side * (6.2 + Math.random() * 14);
      arr[i * 3 + 1] = 0.6 + Math.random() * 6.5;
      arr[i * 3 + 2] = -Math.random() * 130;
    }
    return arr;
  }, []);

  // Scroll BOTH textures & landmarks directly at native 60-144 FPS using delta clamping
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const liveScroll = scrollSpeedRef ? scrollSpeedRef.current : scrollSpeed;
    const step = liveScroll * delta;
    asphaltTex.offset.y += step * 0.058;
    asphaltBump.offset.y += step * 0.075;
    groundTex.offset.y += step * 0.06;

    if (propGroupRef.current) {
      const kids = propGroupRef.current.children;
      for (let i = 0; i < kids.length; i++) {
        kids[i].position.z += step;
        if (kids[i].position.z > 25) kids[i].position.z -= SEGMENT_LEN;
      }
    }
    if (lampGroupRef.current) {
      const kids = lampGroupRef.current.children;
      for (let i = 0; i < kids.length; i++) {
        kids[i].position.z += step;
        if (kids[i].position.z > 25) kids[i].position.z -= 220;
      }
    }
    if (streaksRef.current) {
      streaksRef.current.position.z = (streaksRef.current.position.z + step * 1.45) % 45;
      const mat = streaksRef.current.material as THREE.PointsMaterial;
      mat.opacity = Math.min(0.85, Math.max(0.05, (liveScroll - 12) / 55));
    }
  });

  return (
    <>
      <fog attach="fog" args={[palette.fog, palette.fogNear, palette.fogFar]} />

      {/* Realistic gradient sky dome */}
      <mesh scale={[290, 290, 290]}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial map={skyTex} side={THREE.BackSide} depthWrite={false} fog={false} />
      </mesh>

      {/* Studio-crisp 3-point lighting */}
      <ambientLight intensity={palette.ambient} />
      <hemisphereLight args={[palette.hemiSky, palette.hemiGround, 0.9]} />
      <directionalLight
        position={[26, 44, 22]}
        intensity={palette.dirIntensity}
        color={palette.dirColor}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
      />
      <directionalLight position={[-18, 16, -24]} intensity={0.65} color={palette.lamp} />

      {/* Textured ground terrain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, -90]} receiveShadow>
        <planeGeometry args={[340, 360]} />
        <meshStandardMaterial
          map={groundTex}
          roughness={palette.hasGlow ? 0.35 : 0.92}
          metalness={palette.hasGlow ? 0.38 : 0.06}
        />
      </mesh>

      {/* High-clarity PBR asphalt road surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -90]} receiveShadow>
        <planeGeometry args={[ROAD_WIDTH, 340]} />
        <meshStandardMaterial
          map={asphaltTex}
          bumpMap={asphaltBump}
          bumpScale={0.04}
          roughness={palette.hasGlow ? 0.34 : 0.72}
          metalness={palette.hasGlow ? 0.42 : 0.14}
        />
      </mesh>

      {/* Raised metallic guardrails along both sides */}
      {[-ROAD_WIDTH / 2 - 0.35, ROAD_WIDTH / 2 + 0.35].map((x, i) => (
        <React.Fragment key={i}>
          <mesh position={[x, 0.36, -90]}>
            <boxGeometry args={[0.28, 0.38, 340]} />
            <meshStandardMaterial
              color={palette.hasGlow ? palette.edge : '#94a3b8'}
              emissive={palette.hasGlow ? palette.edge : '#000000'}
              emissiveIntensity={palette.hasGlow ? 1.45 : 0}
              metalness={0.78}
              roughness={0.28}
            />
          </mesh>
          <mesh position={[x + (i === 0 ? -0.35 : 0.35), 0.14, -90]}>
            <boxGeometry args={[0.45, 0.28, 340]} />
            <meshStandardMaterial color="#1e293b" roughness={0.85} />
          </mesh>
        </React.Fragment>
      ))}

      {/* Repeating roadside lamps + checkered overhead gantries for unmistakable speed sense */}
      <group ref={lampGroupRef}>
        {Array.from({ length: 11 }).map((_, idx) => {
          const z = 10 - idx * 20;
          const isGantry = idx % 4 === 0;
          return (
            <group key={idx} position={[0, 0, z]}>
              {[-ROAD_WIDTH / 2 - 1.1, ROAD_WIDTH / 2 + 1.1].map((lx, si) => (
                <group key={si} position={[lx, 0, 0]}>
                  {/* Grounded concrete pedestal so pole never appears to float */}
                  <mesh position={[0, 0.15, 0]}>
                    <boxGeometry args={[0.58, 0.7, 0.58]} />
                    <meshStandardMaterial color="#334155" roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 3.8, 0]}>
                    <cylinderGeometry args={[0.11, 0.15, 7.6, 8]} />
                    <meshStandardMaterial color="#475569" metalness={0.8} roughness={0.3} />
                  </mesh>
                  <mesh position={[si === 0 ? 0.7 : -0.7, 7.5, 0]}>
                    <boxGeometry args={[1.6, 0.18, 0.45]} />
                    <meshStandardMaterial color={palette.lamp} emissive={palette.lamp} emissiveIntensity={2.8} />
                  </mesh>
                </group>
              ))}
              {isGantry && (
                <group position={[0, 7.2, 0]}>
                  <mesh>
                    <boxGeometry args={[ROAD_WIDTH + 2.6, 0.8, 0.5]} />
                    <meshStandardMaterial map={checkeredTex} roughness={0.5} />
                  </mesh>
                  <mesh position={[0, -0.46, 0]}>
                    <boxGeometry args={[ROAD_WIDTH + 2.2, 0.14, 0.56]} />
                    <meshStandardMaterial color={palette.edge} emissive={palette.edge} emissiveIntensity={1.6} />
                  </mesh>
                </group>
              )}
            </group>
          );
        })}
      </group>

      {/* Horizon landmarks */}
      {mapId === 'desert-racing' && (
        <mesh position={[0, 26, -195]}>
          <circleGeometry args={[30, 36]} />
          <meshBasicMaterial color="#ffe599" fog={false} />
        </mesh>
      )}

      {mapId === 'space-station' && (
        <>
          <points>
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" count={400} array={starPositions} itemSize={3} />
            </bufferGeometry>
            <pointsMaterial color="#e0f2fe" size={0.62} fog={false} />
          </points>
          <group position={[36, 30, -180]} rotation={[0.35, 0.2, -0.35]}>
            <mesh>
              <sphereGeometry args={[28, 36, 36]} />
              <meshStandardMaterial color="#4f46e5" emissive="#1e1b4b" emissiveIntensity={0.65} roughness={0.65} />
            </mesh>
            <mesh rotation={[Math.PI / 2.2, 0, 0]}>
              <ringGeometry args={[34, 49, 56]} />
              <meshBasicMaterial color="#67e8f9" side={THREE.DoubleSide} transparent opacity={0.52} fog={false} />
            </mesh>
          </group>
        </>
      )}

      {/* High-speed wind/motion streaks */}
      <points ref={streaksRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" count={120} array={streakPositions} itemSize={3} />
        </bufferGeometry>
        <pointsMaterial
          color={mapId === 'desert-racing' ? '#fde68a' : palette.lamp}
          size={0.34}
          transparent
          opacity={0.3}
        />
      </points>

      {/* Scenery landmarks per circuit (no castShadow on distant repeating props for flat 60+ FPS) */}
      <group ref={propGroupRef}>
        {items.map((item, idx) => {
          const xBase = item.side * (ROAD_WIDTH / 2 + 6.2 + item.variant * 8);

          if (mapId === 'neon-cyber-city' || mapId === 'tokyo-night') {
            return (
              <group key={idx} position={[xBase, 0, item.z]}>
                <mesh position={[0, item.height / 2, 0]}>
                  <boxGeometry args={[item.width, item.height, item.depth]} />
                  <meshStandardMaterial
                    map={idx % 2 === 0 ? bldgTexA : bldgTexB}
                    roughness={0.35}
                    metalness={0.55}
                  />
                </mesh>
                <mesh position={[-item.side * (item.width / 2 + 0.12), item.height * 0.56, 0]}>
                  <boxGeometry args={[0.16, item.height * (mapId === 'tokyo-night' ? 0.52 : 0.28), mapId === 'tokyo-night' ? 1.8 : 0.65]} />
                  <meshStandardMaterial color={item.color} emissive={item.color} emissiveIntensity={2.2} />
                </mesh>
              </group>
            );
          }

          if (mapId === 'mountain-highway') {
            return (
              <group key={idx} position={[xBase + item.side * 16, 0, item.z]}>
                <mesh position={[0, item.height * 0.52, 0]}>
                  <coneGeometry args={[item.width * 2.0, item.height * 1.18, 6]} />
                  <meshStandardMaterial color="#5c6b7c" roughness={0.92} />
                </mesh>
                <mesh position={[0, item.height * 0.94, 0]}>
                  <coneGeometry args={[item.width * 0.78, item.height * 0.36, 6]} />
                  <meshStandardMaterial color="#f8fafc" roughness={0.72} />
                </mesh>
                <mesh position={[-item.side * 13, 2.5, 2]}>
                  <coneGeometry args={[1.5, 5.0, 7]} />
                  <meshStandardMaterial color="#1a4731" roughness={0.95} />
                </mesh>
              </group>
            );
          }

          if (mapId === 'desert-racing') {
            const isMesa = idx % 3 === 0;
            return (
              <group key={idx} position={[xBase + item.side * 4, 0, item.z]}>
                {isMesa ? (
                  <mesh position={[0, item.height * 0.34, 0]}>
                    <cylinderGeometry args={[item.width * 0.85, item.width * 1.45, item.height * 0.68, 7]} />
                    <meshStandardMaterial color="#a64b2a" roughness={0.94} />
                  </mesh>
                ) : (
                  <mesh position={[0, 1.8 + item.variant * 4.5, 0]} scale={[1.9, 0.75, 1.6]}>
                    <sphereGeometry args={[item.width * 0.9, 10, 8]} />
                    <meshStandardMaterial color="#dc8a45" roughness={0.98} />
                  </mesh>
                )}
              </group>
            );
          }

          if (mapId === 'forest-road') {
            return (
              <group key={idx} position={[item.side * (ROAD_WIDTH / 2 + 3.2 + item.variant * 9), 0, item.z]}>
                <mesh position={[0, 2.4, 0]}>
                  <cylinderGeometry args={[0.34, 0.48, 4.8, 7]} />
                  <meshStandardMaterial color="#4a3121" roughness={0.96} />
                </mesh>
                <mesh position={[0, 6.4 + item.variant * 3, 0]}>
                  <coneGeometry args={[2.7 + item.variant, 7.2 + item.variant * 2, 8]} />
                  <meshStandardMaterial color={idx % 2 === 0 ? '#166534' : '#14532d'} roughness={0.88} />
                </mesh>
                <mesh position={[0, 9.6 + item.variant * 3, 0]}>
                  <coneGeometry args={[1.95, 5.4, 8]} />
                  <meshStandardMaterial color="#15803d" roughness={0.88} />
                </mesh>
              </group>
            );
          }

          if (mapId === 'space-station') {
            return (
              <group key={idx} position={[item.side * (ROAD_WIDTH / 2 + 3.4), 0, item.z]}>
                <mesh position={[0, 4.6, 0]}>
                  <boxGeometry args={[0.65, 9.2, 0.65]} />
                  <meshStandardMaterial color="#334155" metalness={0.85} roughness={0.22} />
                </mesh>
                <mesh position={[0, 9.1, 0]}>
                  <boxGeometry args={[1.0, 0.42, 2.5]} />
                  <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={2.2} />
                </mesh>
                {idx % 8 === 0 && item.side === 1 && (
                  <mesh position={[-(ROAD_WIDTH / 2 + 3.4), 0.2, 0]}>
                    <torusGeometry args={[12.8, 0.48, 10, 32, Math.PI]} />
                    <meshStandardMaterial color="#475569" metalness={0.88} roughness={0.18} />
                  </mesh>
                )}
              </group>
            );
          }

          // racing-circuit grandstands
          return (
            <group key={idx} position={[item.side * (ROAD_WIDTH / 2 + 6.2), 0, item.z]}>
              <mesh position={[item.side * 3.8, 3.0, 0]}>
                <boxGeometry args={[5.8, 6.0, 8.8]} />
                <meshStandardMaterial color={idx % 2 === 0 ? '#1e293b' : '#334155'} roughness={0.68} />
              </mesh>
              <mesh position={[item.side * 1.1, 5.2, 0]}>
                <boxGeometry args={[0.4, 1.0, 8.8]} />
                <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.6} />
              </mesh>
            </group>
          );
        })}
      </group>
    </>
  );
});
