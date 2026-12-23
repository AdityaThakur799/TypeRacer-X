import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface VehiclePhysicsSlot {
  speedKmh: number;
  accelState: 'boost' | 'brake' | 'cruise';
  zOffset: number;
  swayOffset: number;
}

interface VehicleMeshProps {
  vehicleId: string;
  color?: string;
  accent?: string;
  speed?: number;
  accelState?: 'boost' | 'brake' | 'cruise';
  physicsSlot?: VehiclePhysicsSlot; // Mutable ref slot updated at 60 FPS without React re-renders!
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  isPlayer?: boolean;
}

const SpinningWheel: React.FC<{
  position: [number, number, number];
  radius?: number;
  width?: number;
  speedRef: React.MutableRefObject<number>;
  glowColor?: string;
  hubless?: boolean;
}> = ({ position, radius = 0.35, width = 0.26, speedRef, glowColor, hubless }) => {
  const spinRef = useRef<THREE.Group>(null);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    if (spinRef.current) {
      // Physically accurate angular velocity: v / r
      const metersPerSec = (speedRef.current * 1000) / 3600;
      spinRef.current.rotation.x -= (metersPerSec / Math.max(radius, 0.2)) * delta * 0.42;
    }
  });

  return (
    <group position={position}>
      <group ref={spinRef}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius, radius, width, 18]} />
          <meshStandardMaterial color="#12161f" roughness={0.82} metalness={0.14} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]} position={[width * 0.48 * Math.sign(position[0] || 1), 0, 0]}>
          <torusGeometry args={[radius * 0.72, 0.036, 8, 20]} />
          <meshStandardMaterial
            color={hubless && glowColor ? glowColor : '#cbd5e1'}
            emissive={hubless && glowColor ? glowColor : '#000000'}
            emissiveIntensity={hubless ? 2.0 : 0}
            metalness={0.9}
            roughness={0.2}
          />
        </mesh>
        {!hubless && [0, 1, 2, 3, 4].map((spoke) => (
          <mesh key={spoke} rotation={[spoke * ((Math.PI * 2) / 5), 0, 0]}>
            <boxGeometry args={[width + 0.024, radius * 1.16, 0.045]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.88} roughness={0.24} />
          </mesh>
        ))}
        {!hubless && (
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[radius * 0.22, radius * 0.22, width + 0.045, 10]} />
            <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.25} />
          </mesh>
        )}
      </group>
      {!hubless && (
        <mesh position={[width * 0.22 * Math.sign(position[0] || 1), radius * 0.12, -radius * 0.42]}>
          <boxGeometry args={[0.11, 0.13, 0.09]} />
          <meshStandardMaterial color="#ef4444" metalness={0.5} roughness={0.35} />
        </mesh>
      )}
    </group>
  );
};

export const VehicleMesh: React.FC<VehicleMeshProps> = React.memo(({
  vehicleId,
  color = '#38bdf8',
  accent = '#f43f5e',
  speed = 0,
  accelState = 'cruise',
  physicsSlot,
  position = [0, 0, 0] as [number, number, number],
  rotation = [0, 0, 0] as [number, number, number],
  scale = 1,
}) => {
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const flameLeftRef = useRef<THREE.Mesh>(null);
  const flameRightRef = useRef<THREE.Mesh>(null);
  const taillightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const exhaustMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const speedRef = useRef(speed);
  const smoothZRef = useRef(position[2]);
  const smoothXRef = useRef(position[0]);

  const isMoto = vehicleId === 'pulse-bike' || vehicleId === 'tron-moto';
  const isLightcycle = vehicleId === 'tron-moto';
  const isFormula = vehicleId === 'gp-formula';
  const isLMP = vehicleId === 'lemans-proto';
  const isHyperion = vehicleId === 'hyperion-ev';
  const isSupercar = vehicleId === 'valkyrie-x';

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const curSpeed = physicsSlot ? physicsSlot.speedKmh : speed;
    const curState = physicsSlot ? physicsSlot.accelState : accelState;
    const targetZ = physicsSlot ? physicsSlot.zOffset : position[2];
    const targetX = position[0] + (physicsSlot ? physicsSlot.swayOffset : 0);

    speedRef.current = curSpeed;
    const speedNorm = Math.min(1.5, curSpeed / 200);
    const isBoost = curState === 'boost';
    const isBrake = curState === 'brake';

    // Butter-smooth world position interpolation (eliminates jitter completely!)
    if (rootRef.current) {
      smoothZRef.current = THREE.MathUtils.lerp(smoothZRef.current, targetZ, Math.min(1, delta * 7.5));
      smoothXRef.current = THREE.MathUtils.lerp(smoothXRef.current, targetX, Math.min(1, delta * 4.5));
      rootRef.current.position.z = smoothZRef.current;
      rootRef.current.position.x = smoothXRef.current;
    }

    if (bodyRef.current) {
      const vib = curSpeed > 15 ? Math.sin(t * 24) * 0.006 * speedNorm : 0.0015 * Math.sin(t * 3.5);
      const hover = isHyperion ? Math.sin(t * 5) * 0.045 + 0.14 : 0;
      bodyRef.current.position.y = THREE.MathUtils.lerp(bodyRef.current.position.y, hover + vib, Math.min(1, delta * 12));

      // Weight transfer pitch: lift nose on throttle boost (+X), dive nose on braking (-X)
      const targetPitch = isBoost ? 0.036 : isBrake ? -0.052 : speedNorm * 0.008;
      bodyRef.current.rotation.x = THREE.MathUtils.lerp(bodyRef.current.rotation.x, targetPitch, Math.min(1, delta * 9));

      // Subtle aerodynamic roll into sway
      const swayVel = physicsSlot ? (targetX - smoothXRef.current) * 0.16 : Math.sin(t * 1.9) * 0.015 * speedNorm;
      bodyRef.current.rotation.z = THREE.MathUtils.lerp(bodyRef.current.rotation.z, Math.max(-0.08, Math.min(0.08, swayVel)), Math.min(1, delta * 7));
    }

    // Update emissive brake light & exhaust intensity directly on GPU material (NO light mount/unmount shader stutters!)
    if (taillightMatRef.current) {
      const targetEm = isBrake ? 5.6 : isBoost ? 1.4 : 2.1;
      taillightMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(taillightMatRef.current.emissiveIntensity, targetEm, Math.min(1, delta * 14));
    }
    if (exhaustMatRef.current) {
      const targetEx = isBoost ? 3.4 : curSpeed > 90 ? 1.0 : 0.0;
      exhaustMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(exhaustMatRef.current.emissiveIntensity, targetEx, Math.min(1, delta * 12));
    }

    // Exhaust flames scale smoothly
    const flameTarget = isBoost ? 1.45 + 0.35 * Math.sin(t * 48) : curSpeed > 95 ? 0.32 + speedNorm * 0.25 : 0.001;
    if (flameLeftRef.current) {
      flameLeftRef.current.scale.set(1, flameTarget, 1);
      flameLeftRef.current.visible = flameTarget > 0.04;
      (flameLeftRef.current.material as THREE.MeshBasicMaterial).color.set(isBoost ? '#38bdf8' : '#f59e0b');
    }
    if (flameRightRef.current) {
      flameRightRef.current.scale.set(1, flameTarget, 1);
      flameRightRef.current.visible = flameTarget > 0.04;
      (flameRightRef.current.material as THREE.MeshBasicMaterial).color.set(isBoost ? '#38bdf8' : '#f59e0b');
    }
  });

  const ContactShadow = ({ w = 2.45, l = 4.8 }: { w?: number; l?: number }) => (
    <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[w, l]} />
      <meshBasicMaterial color="#000000" transparent opacity={0.56} depthWrite={false} />
    </mesh>
  );

  if (isMoto) {
    return (
      <group ref={rootRef} position={position} rotation={rotation} scale={scale}>
        <ContactShadow w={1.3} l={3.4} />
        <group ref={bodyRef}>
          <SpinningWheel position={[0, 0.43, -1.08]} radius={0.43} width={0.22} speedRef={speedRef} glowColor={isLightcycle ? accent : undefined} hubless={isLightcycle} />
          <SpinningWheel position={[0, 0.44, 1.08]} radius={0.44} width={isLightcycle ? 0.36 : 0.28} speedRef={speedRef} glowColor={isLightcycle ? color : undefined} hubless={isLightcycle} />
          <mesh position={[0, 0.76, 0]} castShadow>
            <boxGeometry args={[0.46, 0.44, 1.8]} />
            <meshPhysicalMaterial color={color} metalness={0.78} roughness={0.14} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.82, -0.84]} rotation={[0.46, 0, 0]} castShadow>
            <boxGeometry args={[0.42, 0.32, 0.7]} />
            <meshPhysicalMaterial color={color} metalness={0.82} roughness={0.12} clearcoat={1} />
          </mesh>
          <mesh position={[0, 1.08, -0.6]} rotation={[0.72, 0, 0]}>
            <boxGeometry args={[0.36, 0.08, 0.58]} />
            <meshPhysicalMaterial color="#09101f" metalness={0.95} roughness={0.05} transparent opacity={0.86} />
          </mesh>
          {isLightcycle && (
            <>
              <mesh position={[0.25, 0.7, 0]}>
                <boxGeometry args={[0.045, 0.065, 1.9]} />
                <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={2.2} />
              </mesh>
              <mesh position={[-0.25, 0.7, 0]}>
                <boxGeometry args={[0.045, 0.065, 1.9]} />
                <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={2.2} />
              </mesh>
            </>
          )}
          <mesh position={[0, 1.28, 0.08]} rotation={[0.82, 0, 0]} castShadow>
            <capsuleGeometry args={[0.17, 0.48, 6, 12]} />
            <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.3} />
          </mesh>
          <mesh position={[0, 1.48, -0.28]} castShadow>
            <sphereGeometry args={[0.17, 16, 16]} />
            <meshPhysicalMaterial color="#f1f5f9" metalness={0.55} roughness={0.14} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.82, -1.2]}>
            <boxGeometry args={[0.3, 0.1, 0.05]} />
            <meshStandardMaterial color="#f8fafc" emissive="#e0f2fe" emissiveIntensity={2.6} />
          </mesh>
          <mesh position={[0, 0.84, 1.04]}>
            <boxGeometry args={[0.3, 0.1, 0.06]} />
            <meshStandardMaterial ref={taillightMatRef} color="#ff2048" emissive="#ff2048" emissiveIntensity={2.1} />
          </mesh>
          <mesh ref={flameLeftRef} position={[0, 0.62, 1.5]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.12, 0.75, 8]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} />
          </mesh>
        </group>
      </group>
    );
  }

  if (isFormula) {
    return (
      <group ref={rootRef} position={position} rotation={rotation} scale={scale}>
        <ContactShadow w={2.5} l={4.9} />
        <group ref={bodyRef}>
          <SpinningWheel position={[-0.98, 0.37, -1.36]} radius={0.37} width={0.34} speedRef={speedRef} />
          <SpinningWheel position={[0.98, 0.37, -1.36]} radius={0.37} width={0.34} speedRef={speedRef} />
          <SpinningWheel position={[-1.04, 0.39, 1.26]} radius={0.39} width={0.44} speedRef={speedRef} />
          <SpinningWheel position={[1.04, 0.39, 1.26]} radius={0.39} width={0.44} speedRef={speedRef} />
          <mesh position={[0, 0.43, 0.14]} castShadow>
            <boxGeometry args={[0.9, 0.38, 2.75]} />
            <meshPhysicalMaterial color={color} metalness={0.68} roughness={0.18} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.32, -1.6]} rotation={[0.15, 0, 0]} castShadow>
            <boxGeometry args={[0.38, 0.22, 1.5]} />
            <meshPhysicalMaterial color={color} metalness={0.7} roughness={0.18} clearcoat={1} />
          </mesh>
          {[-0.66, 0.66].map((sx) => (
            <mesh key={sx} position={[sx, 0.38, 0.22]} castShadow>
              <boxGeometry args={[0.44, 0.32, 1.8]} />
              <meshPhysicalMaterial color={accent} metalness={0.58} roughness={0.22} clearcoat={0.9} />
            </mesh>
          ))}
          <mesh position={[0, 0.17, -2.14]}>
            <boxGeometry args={[2.12, 0.06, 0.44]} />
            <meshStandardMaterial color="#0f172a" metalness={0.55} roughness={0.38} />
          </mesh>
          <mesh position={[0, 0.94, 1.66]}>
            <boxGeometry args={[1.72, 0.08, 0.44]} />
            <meshStandardMaterial color={accent} metalness={0.68} roughness={0.2} />
          </mesh>
          {[-0.82, 0.82].map((wx) => (
            <mesh key={wx} position={[wx, 0.7, 1.66]}>
              <boxGeometry args={[0.06, 0.56, 0.46]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          ))}
          <mesh position={[0, 0.9, 0.36]}>
            <boxGeometry args={[0.32, 0.4, 0.68]} />
            <meshPhysicalMaterial color={color} metalness={0.68} roughness={0.18} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.8, -0.22]}>
            <sphereGeometry args={[0.2, 16, 16]} />
            <meshPhysicalMaterial color={accent} metalness={0.52} roughness={0.16} clearcoat={1} />
          </mesh>
          <mesh position={[0, 0.38, 1.82]}>
            <boxGeometry args={[0.22, 0.16, 0.06]} />
            <meshStandardMaterial ref={taillightMatRef} color="#ff2048" emissive="#ff2048" emissiveIntensity={2.1} />
          </mesh>
          <mesh ref={flameLeftRef} position={[0, 0.34, 2.02]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.14, 0.85, 8]} />
            <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} />
          </mesh>
        </group>
      </group>
    );
  }

  return (
    <group ref={rootRef} position={position} rotation={rotation} scale={scale}>
      <ContactShadow w={isSupercar ? 2.6 : 2.4} l={4.85} />
      <group ref={bodyRef}>
        {!isHyperion && (
          <>
            <SpinningWheel position={[-0.96, 0.35, -1.28]} radius={0.35} width={0.27} speedRef={speedRef} />
            <SpinningWheel position={[0.96, 0.35, -1.28]} radius={0.35} width={0.27} speedRef={speedRef} />
            <SpinningWheel position={[-0.99, 0.37, 1.25]} radius={0.37} width={0.32} speedRef={speedRef} />
            <SpinningWheel position={[0.99, 0.37, 1.25]} radius={0.37} width={0.32} speedRef={speedRef} />
          </>
        )}

        <mesh position={[0, isSupercar || isLMP ? 0.44 : 0.48, 0]} castShadow receiveShadow>
          <boxGeometry args={[isSupercar ? 2.08 : 1.94, isSupercar ? 0.44 : 0.48, 4.18]} />
          <meshPhysicalMaterial
            color={color}
            metalness={isHyperion ? 0.86 : 0.78}
            roughness={isHyperion ? 0.14 : 0.16}
            clearcoat={1}
            clearcoatRoughness={0.05}
          />
        </mesh>

        <mesh position={[0, isSupercar ? 0.57 : 0.64, -1.48]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[isSupercar ? 1.88 : 1.76, 0.22, 1.28]} />
          <meshPhysicalMaterial color={color} metalness={0.8} roughness={0.15} clearcoat={1} />
        </mesh>

        <mesh position={[0, 0.22, -2.1]}>
          <boxGeometry args={[isSupercar ? 2.16 : 2.0, 0.08, 0.4]} />
          <meshStandardMaterial color="#0b101b" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.25, 0]}>
          <boxGeometry args={[isSupercar ? 2.14 : 2.0, 0.085, 2.75]} />
          <meshStandardMaterial
            color={accent}
            emissive={isHyperion ? accent : '#000000'}
            emissiveIntensity={isHyperion ? 1.5 : 0}
            metalness={0.65}
            roughness={0.28}
          />
        </mesh>

        <mesh position={[0, isSupercar || isLMP ? 0.82 : 0.9, -0.58]} rotation={[-0.68, 0, 0]}>
          <boxGeometry args={[isSupercar ? 1.48 : 1.54, 0.08, 0.86]} />
          <meshPhysicalMaterial color="#07101f" metalness={0.95} roughness={0.06} clearcoat={1} />
        </mesh>
        <mesh position={[0, isSupercar || isLMP ? 0.82 : 0.9, 0.92]} rotation={[0.58, 0, 0]}>
          <boxGeometry args={[isSupercar ? 1.46 : 1.52, 0.08, 0.94]} />
          <meshPhysicalMaterial color="#07101f" metalness={0.95} roughness={0.06} clearcoat={1} />
        </mesh>
        <mesh position={[0, isSupercar || isLMP ? 0.8 : 0.9, 0.18]} castShadow>
          <boxGeometry args={[isSupercar ? 1.46 : 1.52, isSupercar || isLMP ? 0.36 : 0.44, 1.38]} />
          <meshPhysicalMaterial color="#08111f" metalness={0.94} roughness={0.08} clearcoat={1} />
        </mesh>
        <mesh position={[0, isSupercar || isLMP ? 1.0 : 1.13, 0.2]} castShadow>
          <boxGeometry args={[isSupercar ? 1.36 : 1.44, 0.08, 1.24]} />
          <meshPhysicalMaterial color={color} metalness={0.8} roughness={0.14} clearcoat={1} />
        </mesh>

        {[-1.04, 1.04].map((mx) => (
          <mesh key={mx} position={[mx, 0.78, -0.45]}>
            <boxGeometry args={[0.18, 0.09, 0.22]} />
            <meshPhysicalMaterial color={color} metalness={0.78} roughness={0.18} clearcoat={1} />
          </mesh>
        ))}

        <mesh position={[0, isSupercar ? 0.69 : 0.76, -1.48]} rotation={[0.14, 0, 0]}>
          <boxGeometry args={[0.28, 0.025, 1.22]} />
          <meshStandardMaterial color={accent} metalness={0.45} roughness={0.28} />
        </mesh>

        {isLMP && (
          <mesh position={[0, 1.06, 1.26]}>
            <boxGeometry args={[0.06, 0.44, 1.2]} />
            <meshPhysicalMaterial color={accent} metalness={0.62} roughness={0.2} clearcoat={1} />
          </mesh>
        )}

        {!isHyperion && (
          <group position={[0, isSupercar || isLMP ? 0.96 : 1.02, 1.88]}>
            <mesh castShadow>
              <boxGeometry args={[isSupercar ? 2.12 : 1.94, 0.07, 0.38]} />
              <meshPhysicalMaterial color={accent} metalness={0.64} roughness={0.22} clearcoat={1} />
            </mesh>
            {[-0.64, 0.64].map((sx) => (
              <mesh key={sx} position={[sx, -0.2, 0]}>
                <boxGeometry args={[0.08, 0.4, 0.24]} />
                <meshStandardMaterial color="#0b101b" />
              </mesh>
            ))}
          </group>
        )}

        {[-0.5, 0, 0.5].map((fx) => (
          <mesh key={fx} position={[fx, 0.2, 2.08]}>
            <boxGeometry args={[0.07, 0.22, 0.16]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
        ))}

        {isHyperion && (
          <>
            {[[-0.86, 0.24, -1.26], [0.86, 0.24, -1.26], [-0.88, 0.24, 1.24], [0.88, 0.24, 1.24]].map((p, i) => (
              <group key={i} position={p as [number, number, number]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.32, 0.32, 0.28, 16]} />
                  <meshStandardMaterial color="#0b1220" metalness={0.8} roughness={0.28} />
                </mesh>
                <mesh rotation={[0, Math.PI / 2, 0]} position={[0.15 * Math.sign(p[0]), 0, 0]}>
                  <torusGeometry args={[0.24, 0.032, 8, 20]} />
                  <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={2.0} />
                </mesh>
              </group>
            ))}
          </>
        )}

        <mesh position={[0, isSupercar ? 0.49 : 0.56, -2.1]}>
          <boxGeometry args={[1.8, 0.09, 0.06]} />
          <meshStandardMaterial color="#f8fafc" emissive="#bae6fd" emissiveIntensity={2.8} />
        </mesh>

        {/* Full-width dynamic taillight / BRAKE bar (GPU emissive — zero stutter!) */}
        <mesh position={[0, isSupercar ? 0.56 : 0.62, 2.11]}>
          <boxGeometry args={[1.88, 0.11, 0.07]} />
          <meshStandardMaterial ref={taillightMatRef} color="#ff2048" emissive="#ff2048" emissiveIntensity={2.1} />
        </mesh>

        {[-0.4, 0.4].map((ex, i) => (
          <group key={ex} position={[ex, 0.28, 2.12]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.095, 0.115, 0.14, 12]} />
              <meshStandardMaterial
                ref={i === 0 ? exhaustMatRef : undefined}
                color="#334155"
                emissive="#38bdf8"
                emissiveIntensity={0}
              />
            </mesh>
            <mesh ref={i === 0 ? flameLeftRef : flameRightRef} position={[0, 0, 0.42]} rotation={[Math.PI / 2, 0, 0]}>
              <coneGeometry args={[0.11, 0.85, 8]} />
              <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
});
