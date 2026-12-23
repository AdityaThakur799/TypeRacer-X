import React, { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VehicleMesh } from './VehicleMesh';

const Turntable: React.FC<{ vehicleId: string; color: string; accent: string }> = ({ vehicleId, color, accent }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (ref.current) {
      ref.current.rotation.y += delta * 0.5;
    }
  });
  return (
    <group ref={ref}>
      <VehicleMesh vehicleId={vehicleId} color={color} accent={accent} speed={65} position={[0, 0.08, 0]} scale={1.18} />
    </group>
  );
};

interface VehicleShowcaseProps {
  vehicleId: string;
  color: string;
  accent?: string;
}

export const VehicleShowcase: React.FC<VehicleShowcaseProps> = ({ vehicleId, color, accent = '#f43f5e' }) => {
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [4.5, 2.2, 5.0], fov: 38 }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.2,
      }}
      className="w-full h-full"
    >
      <color attach="background" args={['#080d18']} />
      <fog attach="fog" args={['#080d18', 11, 28]} />
      <ambientLight intensity={0.78} />
      <hemisphereLight args={['#cbd5e1', '#0f172a', 0.8]} />
      <directionalLight position={[6, 11, 6]} intensity={2.4} color="#f8fafc" castShadow />
      <pointLight position={[-5, 3, -4]} intensity={20} color={color} distance={18} />
      <pointLight position={[5, 2, 4]} intensity={14} color={accent} distance={16} />

      <mesh position={[0, -0.05, 0]} receiveShadow>
        <cylinderGeometry args={[3.4, 3.65, 0.16, 48]} />
        <meshStandardMaterial color="#0f172a" metalness={0.78} roughness={0.24} />
      </mesh>
      <mesh position={[0, 0.036, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[3.16, 3.28, 64]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.6} />
      </mesh>

      <Turntable vehicleId={vehicleId} color={color} accent={accent} />
    </Canvas>
  );
};
