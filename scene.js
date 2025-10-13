import * as THREE from 'three/webgpu';
import { FontLoader, RoomEnvironment, TextGeometry } from 'three/examples/jsm/Addons.js';
import {
    instancedBufferAttribute,
    float,
    color,
    uv,
    metalness,
    hue,
    length,
    step,
    mix,
    vec3,
    positionLocal,
    roughness,
    storage,
    attribute,
    Fn,
    instanceIndex,
    mx_noise_vec3,
    time,
    uniform,
    rotate,
    mx_noise_float,
    transmission,
    dispersion,
    ior,
    instancedArray,
    thickness,
    sheen,
    iridescence,
    smoothstep,
    blur,
    oneMinus,
    sub,
    pass,
    mrt,
    output,
    normalView,
  } from 'three/tsl';

const ws = new WebSocket('ws://localhost:8081');

ws.onopen = function () {
    console.log('WebSocket connected');
}

ws.onmessage = function (event) {
    try {
        const messageData = JSON.parse(event.data);
        
        // Extract the raw value from the OSC message
        const rawValue = messageData.args[0].value;
        const roundedValue = Math.round(rawValue * 10000) / 10000;
        console.log('OSC Value:', roundedValue); // This will log: 60
        
        
    } catch (error) {
        console.error('Error parsing OSC message:', error);
    }
}
const sizes = {
    width: window.innerWidth,
    height: window.innerHeight
}

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGPURenderer({ antialias: true });

document.body.appendChild(renderer.domElement);

renderer.setSize(window.innerWidth, window.innerHeight);
camera.position.z = 5;

scene.add(camera);
scene.background = null; // White background

const environment = new RoomEnvironment();
const pmremGenerator = new THREE.PMREMGenerator(renderer);
scene.environment = pmremGenerator.fromSceneAsync(environment).texture;

scene.environmentIntensity = 0.8;

const light = new THREE.DirectionalLight("#e7e2ca",5);
light.position.x = 0.0;
light.position.y = 1.2;
light.position.z = 3.86;

scene.add(light);

// load font
const loader = new FontLoader();
loader.load('https://threejs.org/examples/fonts/helvetiker_regular.typeface.json', function (font) {
    const text_geo = new TextGeometry('CRUSH', {
        font: font,
        size: 1.0,
        depth: 0.2,
        bevelEnabled: true,
        bevelThickness: 0.1,
        bevelSize: 0.01,
        bevelOffset: 0,
        bevelSegments: 1
    });

    // center the text
    text_geo.computeBoundingBox();
    const centerOffset = - 0.5 * ( text_geo.boundingBox.max.x - text_geo.boundingBox.min.x );
    const centerOffsety = - 0.5 * ( text_geo.boundingBox.max.y - text_geo.boundingBox.min.y );
    text_geo.translate( centerOffset, centerOffsety, 0 );
    
    // Create mesh inside the callback
    const mesh = new THREE.Mesh(
        text_geo,
        new THREE.MeshStandardMaterial({
            color: "#656565",
            metalness: 0.4,
            roughness: 0.3
        })
    );
    
    // Add mesh to scene
    scene.add(mesh);

    // capture mouse events, uniform
    const u_input_pos = uniform( new THREE.Vector3(0, 0, 0));
    const u_input_pos_press = uniform( 0.0 );

    const u_spring = uniform( 0.1 );
    const u_friction = uniform( .75 );

    const u_noise_amp = uniform( 1.6 );

    // during pointer move, raycast to see what part of mesh is being hovered over
    const ray_cast = new THREE.Raycaster();

    window.addEventListener(
        'pointerup',
        (event) => {
          u_input_pos_press.value = 0.0;
        },
        { passive: false }
    );

    window.addEventListener(
        'pointermove',
        (event) => {
            const x = event.clientX / sizes.width - 0.5;
            const y = event.clientY / sizes.height - 0.5;
            
            const _p = new THREE.Vector2(x, -y).multiplyScalar(2.0);
            ray_cast.setFromCamera(_p, camera);
            const intersect = ray_cast.intersectObject(mesh, true);
            if (intersect.length) {
                u_input_pos_press.value = 1.0;
                u_input_pos.value = intersect[0].point;
            }
        },
        { passive: false }
    );


    // UNIFORMS GO HERE!
    

    // number of vertices
    const count = text_geo.attributes.position.count;
    // original position of each vertex for returning to original position
    const initial_position = storage( text_geo.attributes.position, "vec3", count );
    // normal of each original vertex position, direction of displacement
    const normal_at = storage( text_geo.attributes.normal, "vec3", count );
    // buffer to store modified vertex positions
    const position_storage_at = storage(new THREE.StorageBufferAttribute(count, 3), "vec3", count);
    // buffer to store velocity
    const velocity_storage_at  = storage(new THREE.StorageBufferAttribute(count, 3), "vec3", count);

    // initialize the position storage
    const compute_init = Fn( () => {
        position_storage_at.element( instanceIndex ).assign( initial_position.element( instanceIndex ) );
        velocity_storage_at.element( instanceIndex ).assign( vec3( 0.0, 0.0, 0.0 ) );
    } )().compute( count );

    // run the fucntion on the gpu, runs compute_init once per vertex
    renderer.computeAsync( compute_init );

    const compute_update = Fn( () => {

        // original and current
        const base_position = initial_position.element( instanceIndex );    
        const current_position = position_storage_at.element( instanceIndex );
        const current_velocity = velocity_storage_at.element( instanceIndex );

        // vertex nomral tells which direction to displace in 
        const normal = normal_at.element( instanceIndex );

        const noise = mx_noise_vec3(current_position.mul(0.5).add(vec3(0.0, time, 0.0)), 1.0).mul(u_noise_amp);

        // distance from base position to mouse position
        const distance = length( u_input_pos.sub(base_position) );
        // limit the effect's range: only applies if distance is less than 0.5 
        const pointer_influence = step(distance, .5).mul(1.5);

        // compute dispalced position along normal 
        // where pointer_influence is 0, there'll be no deformation
        const distorted_pos = base_position.add(noise.mul(normal.mul(pointer_influence)));

            //  Rotate the vertices to give the animation a more chaotic feel
            distorted_pos.assign(rotate(distorted_pos, vec3(normal.mul(distance)).mul(pointer_influence)));
            distorted_pos.assign(mix(base_position, distorted_pos, u_input_pos_press));
        // spring implementation
        // velocity += (target_value - current_value) * spring;
        current_velocity.addAssign(distorted_pos.sub(current_position).mul(u_spring));
        // value += velocity;
        current_position.addAssign(current_velocity);
        // velocity *= friction;
        current_velocity.assign(current_velocity.mul(u_friction));
    } )().compute( count );

    mesh.material.positionNode = position_storage_at.toAttribute();




    // base emissive color 
    const emissive_color = color(new THREE.Color("#0000ff"));
    const emissive_bust = 10.0;

    // const emission_bust = step(emission_factor, 0.5).mul(emission_factor);

    const vel_at = velocity_storage_at.toAttribute();
    const hue_rotated = vel_at.mul(Math.PI * 6.0); // eucladian rotation

    // emission factor 
    const emission_factor = length(vel_at).mul(10.0);

    mesh.material.emissiveNode = hue(emissive_color, hue_rotated).mul(emission_factor).mul(emissive_bust);


    renderer.setAnimationLoop(animate);

    function animate() {
        // run compute function
        renderer.computeAsync( compute_update );
        // render the scene
        renderer.renderAsync( scene, camera );
    }



});