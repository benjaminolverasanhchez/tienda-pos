import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  FlatList,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Share,
} from 'react-native';
import { CameraView, useCameraPermissions, BarcodeScanningResult } from 'expo-camera';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';

type Producto = {
  nombre: string;
  precio: number;
};

type ItemCarrito = Producto & {
  codigo: string;
  cantidad: number;
  esManual?: boolean;
};

const STORAGE_KEY = '@pos_tiendita_catalogo_v1';

const CATALOGO_INICIAL: Record<string, Producto> = {
  '7501055300075': { nombre: 'Coca-Cola 600ml', precio: 20.0 },
  '7501000111206': { nombre: 'Sabritas Original 45g', precio: 18.0 },
  '7501030426035': { nombre: 'Bimbo Blanco Chico', precio: 38.0 },
};

export default function PosScannerScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [catalogo, setCatalogo] = useState<Record<string, Producto>>(CATALOGO_INICIAL);
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [ultimoEscaneado, setUltimoEscaneado] = useState<string>('');
  const [estadoEscaneo, setEstadoEscaneo] = useState<string>('Apunta al código de barras');

  const bloqueoEscaneo = useRef(false);
  // Referencia para validar que el código sea estable antes de aceptarlo
  const lecturaCandidata = useRef<{ codigo: string; conteo: number; tiempo: number }>({
    codigo: '',
    conteo: 0,
    tiempo: 0,
  });

  // Estados para Modal de Registrar/Editar Producto con código
  const [modalProductoVisible, setModalProductoVisible] = useState(false);
  const [codigoActual, setCodigoActual] = useState('');
  const [nombreInput, setNombreInput] = useState('');
  const [precioInput, setPrecioInput] = useState('');
  const [esEdicion, setEsEdicion] = useState(false);
  const [codigoEditable, setCodigoEditable] = useState(false);

  // Estados para Modal de Catálogo Completo
  const [modalCatalogoVisible, setModalCatalogoVisible] = useState(false);
  const [busquedaCatalogo, setBusquedaCatalogo] = useState('');

  // Estados para Modal de Importar Catálogo
  const [modalImportarVisible, setModalImportarVisible] = useState(false);
  const [textoImportar, setTextoImportar] = useState('');

  // Estados para Modal de Venta Manual (Pan, granel, etc.)
  const [modalManualVisible, setModalManualVisible] = useState(false);
  const [nombreManualInput, setNombreManualInput] = useState('');
  const [precioManualInput, setPrecioManualInput] = useState('');

  // Estados para Modal de Cobrar
  const [modalCobroVisible, setModalCobroVisible] = useState(false);
  const [pagoInput, setPagoInput] = useState('');

  // Detectar actualizaciones disponibles al abrir la app
  useEffect(() => {
    const revisarActualizacion = async () => {
      if (__DEV__) return;
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          Alert.alert(
            'Actualización disponible',
            'Hay una mejora lista para tu punto de venta. ¿Deseas descargarla ahora?',
            [
              { text: 'Más tarde', style: 'cancel' },
              {
                text: 'Actualizar ahora',
                onPress: async () => {
                  await Updates.fetchUpdateAsync();
                  await Updates.reloadAsync();
                },
              },
            ]
          );
        }
      } catch (e) {
        console.log('Sin conexión para buscar actualizaciones:', e);
      }
    };
    revisarActualizacion();
  }, []);

  useEffect(() => {
    const cargarCatalogo = async () => {
      try {
        const guardado = await AsyncStorage.getItem(STORAGE_KEY);
        if (guardado) {
          setCatalogo({ ...CATALOGO_INICIAL, ...JSON.parse(guardado) });
        }
      } catch (e) {
        console.error('Error cargando catálogo:', e);
      }
    };
    cargarCatalogo();
  }, []);

  const guardarEnStorage = async (nuevoCatalogo: Record<string, Producto>) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nuevoCatalogo));
    } catch (e) {
      console.error('Error guardando catálogo:', e);
    }
  };

  if (!permission) {
    return (
      <View style={styles.center}>
        <Text>Cargando permisos...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.textoPermiso}>
          Necesitamos acceso a la cámara para escanear productos
        </Text>
        <TouchableOpacity style={styles.boton} onPress={requestPermission}>
          <Text style={styles.textoBoton}>Dar permiso de cámara</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const agregarAlCarrito = (codigo: string, prod: Producto, esManual = false) => {
    setCarrito((prev) => {
      const existe = prev.find((item) => item.codigo === codigo);
      if (existe) {
        return prev.map((item) =>
          item.codigo === codigo ? { ...item, cantidad: item.cantidad + 1 } : item
        );
      }
      return [{ codigo, ...prod, cantidad: 1, esManual }, ...prev];
    });
  };

  const manejarEscaneo = ({ data }: BarcodeScanningResult) => {
    if (
      bloqueoEscaneo.current ||
      modalProductoVisible ||
      modalCobroVisible ||
      modalManualVisible ||
      modalCatalogoVisible ||
      modalImportarVisible
    ) {
      return;
    }

    const ahora = Date.now();
    const previa = lecturaCandidata.current;

    // Exige 3 lecturas idénticas consecutivas dentro de 1.2 segundos para evitar lecturas borrosas
    if (previa.codigo === data && ahora - previa.tiempo < 1200) {
      lecturaCandidata.current = {
        codigo: data,
        conteo: previa.conteo + 1,
        tiempo: ahora,
      };
    } else {
      lecturaCandidata.current = {
        codigo: data,
        conteo: 1,
        tiempo: ahora,
      };
      setEstadoEscaneo('Enfocando código...');
      return;
    }

    if (lecturaCandidata.current.conteo < 3) {
      return;
    }

    // Ya confirmó 3 veces el mismo código: procede a registrarlo
    lecturaCandidata.current = { codigo: '', conteo: 0, tiempo: 0 };
    bloqueoEscaneo.current = true;
    setUltimoEscaneado(data);
    setEstadoEscaneo('¡Código confirmado!');

    const productoExistente = catalogo[data];

    if (productoExistente) {
      agregarAlCarrito(data, productoExistente);
      setTimeout(() => {
        bloqueoEscaneo.current = false;
        setEstadoEscaneo('Apunta al código de barras');
      }, 1500);
    } else {
      setCodigoActual(data);
      setNombreInput('');
      setPrecioInput('');
      setEsEdicion(false);
      setCodigoEditable(false);
      setModalProductoVisible(true);
    }
  };

  const guardarProducto = async () => {
    const codigoLimpio = codigoActual.trim();
    const nombreLimpio = nombreInput.trim();
    const precioNum = parseFloat(precioInput);

    if (!codigoLimpio) {
      Alert.alert('Falta código', 'Escribe o escanea el código de barras del producto.');
      return;
    }
    if (!nombreLimpio) {
      Alert.alert('Falta nombre', 'Escribe el nombre del producto.');
      return;
    }
    if (isNaN(precioNum) || precioNum <= 0) {
      Alert.alert('Precio inválido', 'Ingresa un precio mayor a 0.');
      return;
    }

    const nuevoProd: Producto = { nombre: nombreLimpio, precio: precioNum };
    const nuevoCatalogo = { ...catalogo, [codigoLimpio]: nuevoProd };

    setCatalogo(nuevoCatalogo);
    await guardarEnStorage(nuevoCatalogo);

    if (esEdicion || codigoEditable) {
      setCarrito((prev) =>
        prev.map((item) =>
          item.codigo === codigoLimpio
            ? { ...item, nombre: nombreLimpio, precio: precioNum }
            : item
        )
      );
    } else {
      agregarAlCarrito(codigoLimpio, nuevoProd);
    }

    setModalProductoVisible(false);
    setEstadoEscaneo('Apunta al código de barras');
    setTimeout(() => {
      bloqueoEscaneo.current = false;
    }, 800);
  };

  const exportarCatalogo = async () => {
    try {
      const jsonTexto = JSON.stringify(catalogo);
      await Share.share({
        message: jsonTexto,
        title: 'Catálogo Tiendita',
      });
    } catch (e) {
      Alert.alert('Error', 'No se pudo compartir el catálogo.');
    }
  };

  const importarCatalogo = async () => {
    const limpio = textoImportar.trim();
    if (!limpio) {
      Alert.alert('Campo vacío', 'Pega primero el texto del catálogo que te enviaron.');
      return;
    }

    try {
      const inicio = limpio.indexOf('{');
      const fin = limpio.lastIndexOf('}');
      if (inicio === -1 || fin === -1) {
        throw new Error('Formato inválido');
      }

      const jsonExtraido = limpio.slice(inicio, fin + 1);
      const datosImportados = JSON.parse(jsonExtraido);

      if (typeof datosImportados !== 'object' || Array.isArray(datosImportados)) {
        throw new Error('Estructura inválida');
      }

      const validados: Record<string, Producto> = {};
      let contador = 0;

      for (const [codigo, val] of Object.entries(datosImportados)) {
        const prod = val as Producto;
        if (prod && typeof prod.nombre === 'string' && typeof prod.precio === 'number') {
          validados[codigo] = { nombre: prod.nombre, precio: prod.precio };
          contador++;
        }
      }

      if (contador === 0) {
        Alert.alert('Sin productos', 'No se encontraron productos válidos en ese texto.');
        return;
      }

      const fusionado = { ...catalogo, ...validados };
      setCatalogo(fusionado);
      await guardarEnStorage(fusionado);

      setTextoImportar('');
      setModalImportarVisible(false);
      Alert.alert(
        'Catálogo actualizado',
        `Se cargaron ${contador} productos correctamente.`
      );
    } catch (e) {
      Alert.alert(
        'Texto no válido',
        'Asegúrate de copiar completo el mensaje del catálogo sin borrar las llaves { }.'
      );
    }
  };

  const eliminarDelCatalogo = (codigo: string, nombre: string) => {
    Alert.alert(
      'Eliminar producto',
      `¿Seguro que deseas borrar "${nombre}" del catálogo?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            const copia = { ...catalogo };
            delete copia[codigo];
            setCatalogo(copia);
            await guardarEnStorage(copia);
          },
        },
      ]
    );
  };

  const agregarProductoManual = () => {
    const nombreLimpio = nombreManualInput.trim() || 'Artículo suelto';
    const precioNum = parseFloat(precioManualInput);

    if (isNaN(precioNum) || precioNum <= 0) {
      Alert.alert('Precio inválido', 'Ingresa un precio mayor a 0.');
      return;
    }

    const codigoManual = `MANUAL_${nombreLimpio.toUpperCase()}_${precioNum}`;
    agregarAlCarrito(codigoManual, { nombre: nombreLimpio, precio: precioNum }, true);

    setNombreManualInput('');
    setPrecioManualInput('');
    setModalManualVisible(false);
  };

  const cancelarModalProducto = () => {
    setModalProductoVisible(false);
    setEstadoEscaneo('Apunta al código de barras');
    setTimeout(() => {
      bloqueoEscaneo.current = false;
    }, 1000);
  };

  const abrirEdicionProducto = (codigo: string, prod: Producto) => {
    setCodigoActual(codigo);
    setNombreInput(prod.nombre);
    setPrecioInput(prod.precio.toString());
    setEsEdicion(true);
    setCodigoEditable(false);
    setModalProductoVisible(true);
  };

  const abrirNuevoDesdeCatalogo = () => {
    setCodigoActual('');
    setNombreInput('');
    setPrecioInput('');
    setEsEdicion(false);
    setCodigoEditable(true);
    setModalProductoVisible(true);
  };

  const cambiarCantidad = (codigo: string, delta: number) => {
    setCarrito((prev) =>
      prev
        .map((item) =>
          item.codigo === codigo ? { ...item, cantidad: item.cantidad + delta } : item
        )
        .filter((item) => item.cantidad > 0)
    );
  };

  const listaCatalogoFiltrada = Object.entries(catalogo)
    .map(([codigo, prod]) => ({ codigo, ...prod }))
    .filter(
      (item) =>
        item.nombre.toLowerCase().includes(busquedaCatalogo.toLowerCase()) ||
        item.codigo.includes(busquedaCatalogo)
    );

  const total = carrito.reduce((acc, item) => acc + item.precio * item.cantidad, 0);
  const pagoNum = parseFloat(pagoInput) || 0;
  const cambio = pagoNum - total;

  const finalizarVenta = () => {
    if (pagoNum < total) {
      Alert.alert(
        'Pago insuficiente',
        `Faltan $${(total - pagoNum).toFixed(2)} para cubrir el total.`
      );
      return;
    }
    Alert.alert(
      'Venta completada',
      `Total: $${total.toFixed(2)}\nRecibido: $${pagoNum.toFixed(2)}\nCambio: $${cambio.toFixed(2)}`,
      [
        {
          text: 'Listo',
          onPress: () => {
            setCarrito([]);
            setUltimoEscaneado('');
            setPagoInput('');
            setModalCobroVisible(false);
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      {/* Mitad superior: Cámara escáner */}
      <View style={styles.cameraContainer}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{
            barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'qr'],
          }}
          onBarcodeScanned={manejarEscaneo}
        />
        <View style={styles.mira} />
        <View style={styles.badgeEstadoCamara}>
          <Text style={styles.txtEstadoCamara}>{estadoEscaneo}</Text>
        </View>
      </View>

      {/* Mitad inferior: Ticket y controles */}
      <View style={styles.ticketContainer}>
        <View style={styles.barraSuperiorTicket}>
          <Text style={styles.headerTicket} numberOfLines={1}>
            {ultimoEscaneado ? `Cód: ${ultimoEscaneado}` : 'Listo para escanear'}
          </Text>

          <View style={styles.botonesSuperiores}>
            <TouchableOpacity
              style={styles.botonCatalogo}
              onPress={() => {
                setBusquedaCatalogo('');
                setModalCatalogoVisible(true);
              }}
            >
              <Text style={styles.textoBotonPequeno}>Catálogo</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.botonManual}
              onPress={() => {
                setNombreManualInput('');
                setPrecioManualInput('');
                setModalManualVisible(true);
              }}
            >
              <Text style={styles.textoBotonPequeno}>+ Sin código</Text>
            </TouchableOpacity>
          </View>
        </View>

        <FlatList
          data={carrito}
          keyExtractor={(item) => item.codigo}
          renderItem={({ item }) => (
            <View style={styles.filaProducto}>
              <TouchableOpacity
                style={styles.infoProducto}
                onPress={() => abrirEdicionProducto(item.codigo, item)}
                disabled={item.esManual}
              >
                <Text style={styles.nombreProducto}>
                  {item.nombre} {!item.esManual ? '✏️' : ''}
                </Text>
                <Text style={styles.precioUnitario}>${item.precio.toFixed(2)} c/u</Text>
              </TouchableOpacity>

              <View style={styles.controlesCantidad}>
                <TouchableOpacity
                  style={styles.btnCantidad}
                  onPress={() => cambiarCantidad(item.codigo, -1)}
                >
                  <Text style={styles.txtBtnCantidad}>-</Text>
                </TouchableOpacity>

                <Text style={styles.txtCantidad}>{item.cantidad}</Text>

                <TouchableOpacity
                  style={styles.btnCantidad}
                  onPress={() => cambiarCantidad(item.codigo, 1)}
                >
                  <Text style={styles.txtBtnCantidad}>+</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.precioProducto}>
                ${(item.precio * item.cantidad).toFixed(2)}
              </Text>
            </View>
          )}
          ListEmptyComponent={<Text style={styles.vacio}>Sin productos escaneados</Text>}
        />

        <View style={styles.footer}>
          <View>
            <Text style={styles.labelTotal}>Total a pagar</Text>
            <Text style={styles.totalTexto}>${total.toFixed(2)}</Text>
          </View>

          <View style={styles.botonesFooter}>
            <TouchableOpacity
              style={styles.botonLimpiar}
              onPress={() => {
                setCarrito([]);
                setUltimoEscaneado('');
              }}
            >
              <Text style={styles.textoBoton}>Limpiar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.botonCobrar, carrito.length === 0 && styles.botonDeshabilitado]}
              disabled={carrito.length === 0}
              onPress={() => {
                setPagoInput('');
                setModalCobroVisible(true);
              }}
            >
              <Text style={styles.textoBoton}>Cobrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* MODAL 1: Catálogo Completo */}
      <Modal visible={modalCatalogoVisible} animationType="slide">
        <View style={styles.catalogoScreen}>
          <View style={styles.catalogoHeader}>
            <Text style={styles.modalTitulo}>Catálogo ({Object.keys(catalogo).length})</Text>
            <TouchableOpacity
              style={styles.btnNuevoCatalogo}
              onPress={abrirNuevoDesdeCatalogo}
            >
              <Text style={styles.textoBotonPequeno}>+ Nuevo Producto</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.barraSync}>
            <TouchableOpacity style={styles.btnExportar} onPress={exportarCatalogo}>
              <Text style={styles.textoBotonPequeno}>📤 Enviar lista (WhatsApp)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.btnImportar}
              onPress={() => {
                setTextoImportar('');
                setModalImportarVisible(true);
              }}
            >
              <Text style={styles.textoBotonPequeno}>📥 Cargar lista</Text>
            </TouchableOpacity>
          </View>

          <TextInput
            style={styles.input}
            placeholder="Buscar por nombre o código..."
            value={busquedaCatalogo}
            onChangeText={setBusquedaCatalogo}
          />

          <FlatList
            data={listaCatalogoFiltrada}
            keyExtractor={(item) => item.codigo}
            renderItem={({ item }) => (
              <View style={styles.filaCatalogo}>
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={() => abrirEdicionProducto(item.codigo, item)}
                >
                  <Text style={styles.nombreProducto}>{item.nombre}</Text>
                  <Text style={styles.codigoCatalogo}>Cód: {item.codigo}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.badgePrecio}
                  onPress={() => abrirEdicionProducto(item.codigo, item)}
                >
                  <Text style={styles.txtBadgePrecio}>${item.precio.toFixed(2)} ✏️</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.btnAgregarDeCatalogo}
                  onPress={() => {
                    agregarAlCarrito(item.codigo, item);
                    setModalCatalogoVisible(false);
                  }}
                >
                  <Text style={styles.txtBtnAgregar}>+ Venta</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.btnBorrarCatalogo}
                  onPress={() => eliminarDelCatalogo(item.codigo, item.nombre)}
                >
                  <Text style={styles.txtBorrar}>🗑️</Text>
                </TouchableOpacity>
              </View>
            )}
            ListEmptyComponent={
              <Text style={styles.vacio}>No se encontraron productos</Text>
            }
          />

          <TouchableOpacity
            style={styles.btnCerrarCatalogo}
            onPress={() => setModalCatalogoVisible(false)}
          >
            <Text style={styles.textoBoton}>Volver al Escáner</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* MODAL EXTRA: Importar Catálogo */}
      <Modal visible={modalImportarVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitulo}>Cargar Lista de Productos</Text>
            <Text style={styles.modalSubtitulo}>
              Pega aquí el mensaje con los productos que te enviaron por WhatsApp:
            </Text>

            <TextInput
              style={[styles.input, styles.inputMultilinea]}
              placeholder='Pega aquí el texto que empieza con {"750..."}'
              multiline
              numberOfLines={4}
              value={textoImportar}
              onChangeText={setTextoImportar}
              autoFocus
            />

            <View style={styles.modalBotones}>
              <TouchableOpacity
                style={styles.btnModalCancelar}
                onPress={() => setModalImportarVisible(false)}
              >
                <Text style={styles.textoBoton}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnModalGuardar} onPress={importarCatalogo}>
                <Text style={styles.textoBoton}>Guardar Productos</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 2: Registrar o Editar Producto con código */}
      <Modal visible={modalProductoVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitulo}>
              {esEdicion ? 'Editar Producto' : 'Producto Nuevo'}
            </Text>

            {codigoEditable ? (
              <>
                <Text style={styles.labelInput}>Código de barras</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Escribe los números del código"
                  keyboardType="numeric"
                  value={codigoActual}
                  onChangeText={setCodigoActual}
                />
              </>
            ) : (
              <Text style={styles.modalSubtitulo}>Código: {codigoActual}</Text>
            )}

            <Text style={styles.labelInput}>Nombre del producto</Text>
            <TextInput
              style={styles.input}
              placeholder="Ej. Galletas Emperador Chocolate"
              value={nombreInput}
              onChangeText={setNombreInput}
              autoFocus={!codigoEditable}
            />

            <Text style={styles.labelInput}>Precio ($)</Text>
            <TextInput
              style={styles.input}
              placeholder="Ej. 18.50"
              keyboardType="decimal-pad"
              value={precioInput}
              onChangeText={setPrecioInput}
            />

            <View style={styles.modalBotones}>
              <TouchableOpacity style={styles.btnModalCancelar} onPress={cancelarModalProducto}>
                <Text style={styles.textoBoton}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnModalGuardar} onPress={guardarProducto}>
                <Text style={styles.textoBoton}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 3: Agregar Artículo Sin Código */}
      <Modal visible={modalManualVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitulo}>Agregar Sin Código</Text>
            <Text style={styles.modalSubtitulo}>Para pan, granel, frutas o sueltos</Text>

            <View style={styles.atajosRow}>
              {['Pan dulce', 'Bolillo', 'Tortillas', 'Verdura'].map((item) => (
                <TouchableOpacity
                  key={item}
                  style={styles.btnAtajo}
                  onPress={() => setNombreManualInput(item)}
                >
                  <Text style={styles.txtAtajo}>{item}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.labelInput}>Concepto / Nombre</Text>
            <TextInput
              style={styles.input}
              placeholder="Ej. Pan dulce (o deja vacío)"
              value={nombreManualInput}
              onChangeText={setNombreManualInput}
            />

            <Text style={styles.labelInput}>Precio ($)</Text>
            <TextInput
              style={[styles.input, styles.inputGrande]}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={precioManualInput}
              onChangeText={setPrecioManualInput}
              autoFocus
            />

            <View style={styles.modalBotones}>
              <TouchableOpacity
                style={styles.btnModalCancelar}
                onPress={() => setModalManualVisible(false)}
              >
                <Text style={styles.textoBoton}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnModalGuardar} onPress={agregarProductoManual}>
                <Text style={styles.textoBoton}>Agregar al ticket</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 4: Cobrar y Calcular Cambio */}
      <Modal visible={modalCobroVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitulo}>Cobrar Venta</Text>
            <Text style={styles.totalModal}>Total: ${total.toFixed(2)}</Text>

            <Text style={styles.labelInput}>¿Con cuánto paga el cliente?</Text>
            <TextInput
              style={[styles.input, styles.inputGrande]}
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={pagoInput}
              onChangeText={setPagoInput}
              autoFocus
            />

            <View style={styles.billetesRow}>
              {[50, 100, 200, 500].map((billete) => (
                <TouchableOpacity
                  key={billete}
                  style={styles.btnBillete}
                  onPress={() => setPagoInput(billete.toString())}
                >
                  <Text style={styles.txtBillete}>${billete}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.cajaCambio}>
              <Text style={styles.labelCambio}>Cambio a devolver:</Text>
              <Text
                style={[
                  styles.valorCambio,
                  { color: cambio >= 0 ? '#2E7D32' : '#C62828' },
                ]}
              >
                {cambio >= 0 ? `$${cambio.toFixed(2)}` : `Faltan $${Math.abs(cambio).toFixed(2)}`}
              </Text>
            </View>

            <View style={styles.modalBotones}>
              <TouchableOpacity
                style={styles.btnModalCancelar}
                onPress={() => setModalCobroVisible(false)}
              >
                <Text style={styles.textoBoton}>Volver</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btnModalGuardar} onPress={finalizarVenta}>
                <Text style={styles.textoBoton}>Confirmar Cobro</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#121212' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  textoPermiso: { fontSize: 16, textAlign: 'center', marginBottom: 16 },
  cameraContainer: {
    height: '35%',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  camera: { width: '100%', height: '100%' },
  mira: {
    position: 'absolute',
    width: '75%',
    height: 100,
    borderWidth: 2,
    borderColor: '#00E676',
    borderRadius: 12,
  },
  badgeEstadoCamara: {
    position: 'absolute',
    bottom: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  txtEstadoCamara: {
    color: '#00E676',
    fontSize: 12,
    fontWeight: '600',
  },
  ticketContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
  },
  barraSuperiorTicket: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  headerTicket: { fontSize: 12, color: '#666', flex: 1, marginRight: 6 },
  botonesSuperiores: { flexDirection: 'row', gap: 6 },
  botonCatalogo: {
    backgroundColor: '#1976D2',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  botonManual: {
    backgroundColor: '#FF8F00',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  textoBotonPequeno: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  filaProducto: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
  },
  infoProducto: { flex: 1, paddingRight: 8 },
  nombreProducto: { fontSize: 15, fontWeight: '600', color: '#222' },
  precioUnitario: { fontSize: 12, color: '#777', marginTop: 2 },
  controlesCantidad: { flexDirection: 'row', alignItems: 'center', marginRight: 10 },
  btnCantidad: {
    backgroundColor: '#E0E0E0',
    width: 28,
    height: 28,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  txtBtnCantidad: { fontSize: 18, fontWeight: 'bold', color: '#222' },
  txtCantidad: { fontSize: 15, fontWeight: 'bold', marginHorizontal: 10, color: '#111' },
  precioProducto: { fontSize: 15, fontWeight: '700', color: '#111', minWidth: 62, textAlign: 'right' },
  vacio: { textAlign: 'center', color: '#999', marginTop: 30 },
  footer: {
    borderTopWidth: 1,
    borderTopColor: '#DDD',
    paddingTop: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  labelTotal: { fontSize: 12, color: '#666' },
  totalTexto: { fontSize: 24, fontWeight: 'bold', color: '#111' },
  botonesFooter: { flexDirection: 'row', gap: 8 },
  boton: { backgroundColor: '#208AEF', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 8 },
  botonLimpiar: { backgroundColor: '#757575', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 8 },
  botonCobrar: { backgroundColor: '#2E7D32', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 8 },
  botonDeshabilitado: { backgroundColor: '#A5D6A7' },
  textoBoton: { color: '#FFF', fontWeight: 'bold', fontSize: 15 },
  catalogoScreen: { flex: 1, backgroundColor: '#FFF', padding: 18, paddingTop: 40 },
  catalogoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  barraSync: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  btnExportar: {
    flex: 1,
    backgroundColor: '#00897B',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnImportar: {
    flex: 1,
    backgroundColor: '#5E35B1',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  btnNuevoCatalogo: {
    backgroundColor: '#2E7D32',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  filaCatalogo: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EEE',
    gap: 8,
  },
  codigoCatalogo: { fontSize: 12, color: '#888', marginTop: 2 },
  badgePrecio: {
    backgroundColor: '#E3F2FD',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  txtBadgePrecio: { color: '#1565C0', fontWeight: 'bold', fontSize: 14 },
  btnAgregarDeCatalogo: {
    backgroundColor: '#2E7D32',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  txtBtnAgregar: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  btnBorrarCatalogo: { padding: 6 },
  txtBorrar: { fontSize: 16 },
  btnCerrarCatalogo: {
    backgroundColor: '#333',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFF',
    borderRadius: 16,
    padding: 20,
    elevation: 5,
  },
  modalTitulo: { fontSize: 20, fontWeight: 'bold', color: '#111', marginBottom: 4 },
  modalSubtitulo: { fontSize: 13, color: '#666', marginBottom: 12 },
  totalModal: { fontSize: 22, fontWeight: 'bold', color: '#2E7D32', marginBottom: 14 },
  atajosRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  btnAtajo: {
    backgroundColor: '#FFF3E0',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FFB74D',
  },
  txtAtajo: { color: '#E65100', fontWeight: '600', fontSize: 13 },
  labelInput: { fontSize: 14, fontWeight: '600', color: '#333', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: '#CCC',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    marginBottom: 14,
  },
  inputMultilinea: {
    height: 110,
    textAlignVertical: 'top',
    fontSize: 13,
  },
  inputGrande: { fontSize: 22, fontWeight: 'bold', textAlign: 'center' },
  billetesRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  btnBillete: {
    backgroundColor: '#E3F2FD',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#90CAF9',
  },
  txtBillete: { color: '#1565C0', fontWeight: 'bold', fontSize: 14 },
  cajaCambio: {
    backgroundColor: '#F5F5F5',
    padding: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 16,
  },
  labelCambio: { fontSize: 13, color: '#555' },
  valorCambio: { fontSize: 22, fontWeight: 'bold', marginTop: 2 },
  modalBotones: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  btnModalCancelar: { backgroundColor: '#9E9E9E', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 8 },
  btnModalGuardar: { backgroundColor: '#208AEF', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 8 },
});