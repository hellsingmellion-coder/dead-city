import * as THREE from 'three';

// Scratch objects. Every call finishes before the next one starts.
const _boneQ = new THREE.Quaternion();
const _parentQ = new THREE.Quaternion();
const _localQ = new THREE.Quaternion();
const _deltaQ = new THREE.Quaternion();
const _curDir = new THREE.Vector3();
const _worldScale = new THREE.Vector3();
const _euler = new THREE.Euler();

// Parent a weapon socket to the right hand and cancel the hand's world rotation
// and scale, so the weapon can be aimed in the character's own frame.
export function createHandSocket(hand, parent) {
  const socket = new THREE.Object3D();
  if (hand) {
    hand.add(socket);
    hand.updateWorldMatrix(true, false);
    hand.getWorldQuaternion(_boneQ);
    parent.getWorldQuaternion(_parentQ);
    socket.quaternion.copy(_boneQ.invert().multiply(_parentQ));
    hand.getWorldScale(_worldScale);
    socket.scale.setScalar(1 / Math.max(1e-4, _worldScale.x));
  } else {
    parent.add(socket);
    socket.position.set(.25, 1.0, .25);
  }
  return socket;
}

// Keep the weapon level in the character's frame, tilted by pitch (radians).
export function alignSocket(socket, hand, parent, pitch) {
  if (!socket || !hand) return;
  hand.getWorldQuaternion(_boneQ);
  parent.getWorldQuaternion(_parentQ);
  _parentQ.multiply(_localQ.setFromEuler(_euler.set(pitch, 0, 0)));
  socket.quaternion.copy(_boneQ.invert().multiply(_parentQ));
}

// Turn one bone so its child points along a world-space direction. A partial
// blend keeps the move soft instead of snapping the arm.
export function aimBone(bone, child, targetDir, blend = 1) {
  if (!bone) return;
  const joint = child || bone.children.find(c => c.isBone);
  if (!joint) return;
  const offset = joint.position;
  if (offset.lengthSq() < 1e-8) return;
  bone.getWorldQuaternion(_boneQ);
  _curDir.copy(offset).normalize().applyQuaternion(_boneQ).normalize();
  if (_curDir.dot(targetDir) > .9995) return;
  _deltaQ.setFromUnitVectors(_curDir, targetDir);
  // slerp from identity gives the same shortened rotation for blend < 1.
  _localQ.identity().slerp(_deltaQ, blend);
  bone.parent.getWorldQuaternion(_parentQ);
  bone.quaternion.copy(_parentQ.invert().multiply(_localQ).multiply(_boneQ));
}
